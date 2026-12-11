import 'jasmine';
import { TestDatabase } from '../../util/database';
import { Migration, MigrationRunner } from '../../../src/migration';
import { MigrationRecord } from '../../../src/migration/migration-record';
import { TestDatabaseDriver } from '../../../test/util/driver';

function getRiaoMigrationSql() {
	return (
		'CREATE TABLE IF NOT EXISTS "riao_migration" ' +
		'("id" INT AUTO_INCREMENT, "name" VARCHAR(255), ' +
		'"timestamp" TIMESTAMP DEFAULT CURRENT_TIMESTAMP, ' +
		'PRIMARY KEY ("id")); ' +
		'SELECT "COLUMN_NAME" FROM "information_schema"."columns" ' +
		'WHERE ("TABLE_SCHEMA" = ? AND "TABLE_NAME" = ? AND ' +
		'"COLUMN_KEY" = ?) LIMIT 1; SELECT "COLUMN_NAME", ' +
		'"DATA_TYPE" FROM "information_schema"."columns" ' +
		'WHERE ("TABLE_SCHEMA" = ? AND "TABLE_NAME" = ?) ' +
		'ORDER BY "ORDINAL_POSITION" ASC; ' +
		'ALTER TABLE "riao_migration" ADD "package" ' +
		'VARCHAR(255) DEFAULT NULL; ' +
		'SELECT "name" FROM "riao_migration" WHERE ("package" IS NULL)'
	);
}

describe('Migrate', () => {
	let db: TestDatabase;
	let runner: MigrationRunner;

	beforeAll(async () => {
		db = new TestDatabase();
		await db.init();

		runner = new MigrationRunner(db);
	});

	beforeEach(async () => {
		await (db.driver as TestDatabaseDriver).resetTestCapture();
	});

	it('can run migrations', async () => {
		const logged: string[] = [];
		const log = (...args: any[]) => logged.push(args.join(''));

		await runner.run('test/sample-migrations', log);

		expect((db.driver as TestDatabaseDriver).capturedSql).toEqual(
			getRiaoMigrationSql() +
				'; ' +
				'CREATE TABLE IF NOT EXISTS "sample" ("id" INT); ' +
				'INSERT INTO "riao_migration" ("name", "package") ' +
				'VALUES (?, ?); SELECT "TABLE_NAME", "TABLE_TYPE" ' +
				'FROM "information_schema"."tables" ' +
				'WHERE ("TABLE_SCHEMA" = ?)'
		);

		expect((db.driver as TestDatabaseDriver).capturedParams).toEqual([
			undefined, // TODO: Why does build schema add this?
			'riao_migration',
			'PRI',
			undefined,
			'riao_migration',
			'123-sample-migration',
			null,
			undefined,
		]);

		expect(logged.join('')).toEqual(
			'[test]\tDiscovered 1 pending migrations in this direction.' +
				'[test]\tRunning 1 migrations...' +
				'[test]\tUP | 123-sample-migration' +
				'[test]\tRebuilding Schema...' +
				'[test]\tMigrations Complete!'
		);
	});

	it('can run migrations down', async () => {
		const logged: string[] = [];
		const log = (...args: any[]) => logged.push(args.join(''));
		const repo = db.getQueryRepository<MigrationRecord>();
		spyOn(repo, 'find').and.resolveTo([
			{ name: '123-sample-migration' },
		] as MigrationRecord[]);
		spyOn(db, 'getQueryRepository').and.returnValue(repo);

		await runner.run('test/sample-migrations', log, 'down');

		expect((db.driver as TestDatabaseDriver).capturedSql).toEqual(
			getRiaoMigrationSql().replace(
				'; SELECT "name" FROM "riao_migration" ' +
					'WHERE ("package" IS NULL)',
				''
			) +
				'; DROP TABLE "sample"; ' +
				'DELETE FROM "riao_migration" WHERE ' +
				'("name" = ? AND "package" IS NULL); ' +
				'SELECT "TABLE_NAME", "TABLE_TYPE" ' +
				'FROM "information_schema"."tables" ' +
				'WHERE ("TABLE_SCHEMA" = ?)'
		);

		expect((db.driver as TestDatabaseDriver).capturedParams).toEqual([
			undefined,
			'riao_migration',
			'PRI',
			undefined,
			'riao_migration',
			'123-sample-migration',
			undefined,
		]);

		expect(logged.join('')).toEqual(
			'[test]\tDiscovered 1 pending migrations in this direction.' +
				'[test]\tRunning 1 migrations...' +
				'[test]\tDOWN | 123-sample-migration' +
				'[test]\tRebuilding Schema...' +
				'[test]\tMigrations Complete!'
		);
	});

	it('reports when there are no migrations to roll back', async () => {
		const logged: string[] = [];
		const log = (...args: any[]) => logged.push(args.join(''));

		await runner.run('test/sample-migrations', log, 'down');

		expect(logged.join('')).toEqual(
			'[test]\tNo migrations to roll back'
		);
	});

	it('allows using Migration type without explicit generic argument', () => {
		const stringOptionsMigration = new (class extends Migration<string> {})(
			{} as any,
			'example'
		);

		const migration: Migration = stringOptionsMigration;

		expect(migration).toBe(stringOptionsMigration);
	});

	it('can run migrations programmatically', async () => {
		const logged: string[] = [];
		const log = (...args: any[]) => logged.push(args.join(''));

		const migrations = {
			'001-test-migration': new (class extends Migration {
				async up() {
					await this.ddl.createTable({
						name: 'test_table',
						columns: [],
					});
				}

				async down() {}
			})(db),
		};

		await runner.run(migrations, log);

		expect((db.driver as TestDatabaseDriver).capturedSql).toEqual(
			getRiaoMigrationSql() +
				'; ' +
				'CREATE TABLE "test_table"); ' +
				'INSERT INTO "riao_migration" ("name", "package") ' +
				'VALUES (?, ?); ' +
				'SELECT "TABLE_NAME", "TABLE_TYPE" ' +
				'FROM "information_schema"."tables" ' +
				'WHERE ("TABLE_SCHEMA" = ?)'
		);
	});
});
