import 'jasmine';
import { TestDatabase } from '../../util/database';
import { ColumnType, SchemaQueryRepository } from '../../../src';

async function mockDb(): Promise<{
	db: TestDatabase;
	repo: SchemaQueryRepository;
}> {
	const db = new TestDatabase();
	await db.init();
	db.env = <any>{ database: 'riao-sample' };

	return {
		db,
		repo: db.getSchemaQueryRepository(),
	};
}

describe('Schema Query Repository', () => {
	it('can get tables', async () => {
		const { db, repo } = await mockDb();

		await repo.getTables();

		expect(db.driver.capturedSql).toEqual(
			'SELECT "TABLE_NAME", "TABLE_TYPE" FROM "information_schema"."tables" ' +
				'WHERE ("TABLE_SCHEMA" = ?)'
		);

		expect(db.driver.capturedParams).toEqual(['riao-sample']);
	});

	it('can get the primary key', async () => {
		const { db, repo } = await mockDb();

		await repo.getPrimaryKeyName({ table: 'user' });

		expect(db.driver.capturedSql).toEqual(
			'SELECT "COLUMN_NAME" ' +
				'FROM "information_schema"."columns" ' +
				'WHERE ("TABLE_SCHEMA" = ? AND "TABLE_NAME" = ? AND "COLUMN_KEY" = ?) ' +
				'ORDER BY "ORDINAL_POSITION" ASC'
		);

		expect(db.driver.capturedParams).toEqual([
			'riao-sample',
			'user',
			'PRI',
		]);
	});

	it('can get columns', async () => {
		const { db, repo } = await mockDb();

		await repo.getColumns({ table: 'user' });

		expect(db.driver.capturedSql).toEqual(
			'SELECT "COLUMN_NAME" FROM "information_schema"."columns" ' +
				'WHERE ("TABLE_SCHEMA" = ? AND "TABLE_NAME" = ? AND "COLUMN_KEY" = ?) ' +
				'ORDER BY "ORDINAL_POSITION" ASC; ' +
				'SELECT "COLUMN_NAME", "DATA_TYPE" ' +
				'FROM "information_schema"."columns" ' +
				'WHERE ("TABLE_SCHEMA" = ? AND "TABLE_NAME" = ?) ' +
				'ORDER BY "ORDINAL_POSITION" ASC'
		);

		expect(db.driver.capturedParams).toEqual([
			'riao-sample',
			'user',
			'PRI',
			'riao-sample',
			'user',
		]);
	});

	it('returns single, composite and absent primary keys', async () => {
		const { db, repo } = await mockDb();

		expect(
			await repo.getPrimaryKeyName({ table: 'example' })
		).toBeUndefined();
		db.driver.returnValue = [{ COLUMN_NAME: 'column1' }];
		expect(await repo.getPrimaryKeyName({ table: 'example' })).toEqual(
			'column1'
		);
		db.driver.returnValue.push({ COLUMN_NAME: 'column2' });
		expect(await repo.getPrimaryKeyName({ table: 'example' })).toEqual([
			'column1',
			'column2',
		]);
	});

	it('includes all composite key columns in serialized schema', async () => {
		const { repo } = await mockDb();

		spyOn(repo, 'find').and.callFake(async (query) => {
			if (query.table === 'information_schema.tables') {
				return [{ TABLE_NAME: 'example', TABLE_TYPE: 'BASE TABLE' }];
			}
			if (query.columns.length === 1) {
				return [{ COLUMN_NAME: 'column1' }, { COLUMN_NAME: 'column2' }];
			}
			return [
				{ COLUMN_NAME: 'column1', DATA_TYPE: 'int' },
				{ COLUMN_NAME: 'column2', DATA_TYPE: 'int' },
				{ COLUMN_NAME: 'other', DATA_TYPE: 'int' },
			];
		});

		const schema = JSON.parse(JSON.stringify(await repo.getSchema()));
		expect(schema.tables.example).toEqual({
			name: 'example',
			type: 'table',
			columns: {
				column1: { name: 'column1', type: 'INT', primaryKey: true },
				column2: { name: 'column2', type: 'INT', primaryKey: true },
				other: { name: 'other', type: 'INT', primaryKey: false },
			},
			primaryKey: ['column1', 'column2'],
		});
	});

	it('marks columns for single and absent primary keys', async () => {
		const { db, repo } = await mockDb();
		db.driver.returnValue = [
			{ COLUMN_NAME: 'column1', DATA_TYPE: 'int' },
			{ COLUMN_NAME: 'column2', DATA_TYPE: 'int' },
		];

		expect(
			await repo.getColumns({ table: 'example', primaryKey: 'column1' })
		).toEqual([
			{ name: 'column1', type: ColumnType.INT, primaryKey: true },
			{ name: 'column2', type: ColumnType.INT, primaryKey: false },
		]);
		spyOn(repo, 'getPrimaryKeyName').and.resolveTo(undefined);
		expect(await repo.getColumns({ table: 'example' })).toEqual([
			{ name: 'column1', type: ColumnType.INT, primaryKey: false },
			{ name: 'column2', type: ColumnType.INT, primaryKey: false },
		]);
	});
});
