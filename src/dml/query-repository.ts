import { Repository, RepositoryOptions, RepositoryInit } from '../repository';
import { DatabaseRecord } from '../record';
import {
	DatabaseQueryBuilder,
	DeleteOptions,
	InsertOneOptions,
	InsertOptions,
	SelectQuery,
	UpdateOptions,
} from '../dml';
import { Schema } from '../schema';
import { DatabaseFunctions } from '../functions';
import { CountParams } from '../functions/signatures/count';
import { SetOptions } from './set-options';
import { Expression, Identifier, plus, minus, MathToken } from '../expression';

export interface QueryRepositoryOptions extends RepositoryOptions {
	table?: string;
	identifiedBy?: string;
	queryBuilderType: typeof DatabaseQueryBuilder;
}

export interface QueryRepositoryInit extends RepositoryInit {
	schema?: Schema;
}

/**
 * Use the Query Repository to query a database
 */
export class QueryRepository<
	T extends DatabaseRecord = DatabaseRecord
> extends Repository {
	protected schema?: Schema;
	protected table?: string;
	protected identifiedBy?: string;
	protected queryBuilderType: typeof DatabaseQueryBuilder;

	public constructor(options: QueryRepositoryOptions) {
		super(options);

		this.table = options.table ?? this.table;
		this.identifiedBy = options.identifiedBy ?? this.identifiedBy;
		this.queryBuilderType =
			options.queryBuilderType ?? this.queryBuilderType;
	}

	public override init(options: QueryRepositoryInit) {
		super.init(options);

		this.schema = options.schema;
		this.getIdentifier();
		this.isReady = true;
	}

	public getTableName(): null | string {
		return this.table ?? null;
	}

	public getIdentifier(): null | string {
		if (
			!this.identifiedBy &&
			this.table &&
			this.schema &&
			this.table in this.schema.tables
		) {
			const primaryKey = this.schema.tables[this.table].primaryKey;
			if (typeof primaryKey === 'string') {
				this.identifiedBy = primaryKey;
			}
		}

		return this.identifiedBy ?? null;
	}

	public getQueryBuilder(): DatabaseQueryBuilder {
		return new this.queryBuilderType();
	}

	/**
	 * Finds entities matching given criteria
	 *
	 * @param selectQuery Select query
	 * @returns Found entities
	 */
	public async find(selectQuery: SelectQuery<T>): Promise<T[]> {
		selectQuery.table = selectQuery.table || this.table;

		const query = this.getQueryBuilder()
			.select(selectQuery)
			.toDatabaseQuery();

		const { results } = await this.query(query);

		return (results ?? []) as T[];
	}

	/**
	 * Finds one entity matching given criteria
	 *
	 * @param selectQuery Select query
	 * @returns Found entity or `null`
	 */
	public async findOne(selectQuery: SelectQuery<T>): Promise<null | T> {
		selectQuery.table = selectQuery.table || this.table;

		const query = this.getQueryBuilder()
			.select({
				...selectQuery,
				limit: 1,
			})
			.toDatabaseQuery();

		const { results } = await this.query(query);

		if (!results?.length) {
			return null;
		}

		return results[0] as T;
	}

	public async findById(id: number | string): Promise<null | T> {
		// Ready-check before throwing a PK error
		this.readyCheck();

		if (!this.getIdentifier()) {
			throw new Error(
				'findById() Could not determine PK for table "' +
					this.table +
					'"'
			);
		}

		return await this.findOne({
			where: <any>{ [this.identifiedBy as string]: id },
		});
	}

	/**
	 * Finds one entity matching given criteria, or throws error
	 *
	 * @param selectQuery Select query
	 * @param error Error to throw
	 * @returns Found entity
	 */
	public async findOneOrFail(
		selectQuery: SelectQuery<T>,
		error?: Error
	): Promise<T> {
		selectQuery.table = selectQuery.table || this.table;

		const result = await this.findOne(selectQuery);

		if (result === null) {
			throw error ?? new Error('Result not found!');
		}

		return result;
	}

	public async count(
		selectQuery: SelectQuery<T> = {},
		params?: CountParams
	): Promise<number> {
		// When groupBy is present, count the distinct combinations
		// of groupBy columns using COUNT(DISTINCT col1, col2, ...)
		if (selectQuery.groupBy && selectQuery.groupBy.length > 0) {
			const { count } = await this.findOneOrFail({
				...selectQuery,
				groupBy: undefined,
				columns: [
					{
						query: DatabaseFunctions.count({
							distinct: true,
							columns: selectQuery.groupBy as string[],
						}),
						as: 'count',
					},
				],
			});

			return +count;
		}

		const { count } = await this.findOneOrFail({
			...selectQuery,
			columns: [
				{
					query: DatabaseFunctions.count(params),
					as: 'count',
				},
			],
		});

		return +count;
	}

	/**
	 * Insert one or multiple items into the database
	 *
	 * @param insertOptions Insert options
	 * @returns Inserted item(s)
	 */
	public async insert(insertOptions: InsertOptions<T>): Promise<void> {
		const table = insertOptions.table || this.table;

		if (!table) {
			throw new Error(
				'Cannot insert on query repository without a table.'
			);
		}

		const query = this.getQueryBuilder()
			.insert({
				table,
				primaryKey: undefined,
				...insertOptions,
			})
			.toDatabaseQuery();

		await this.query(query);
	}

	/**
	 * Insert one item into the database
	 *
	 * @param insertOptions Insert options
	 * @returns Inserted item
	 */
	public async insertOne(
		insertOptions: InsertOneOptions<T>
	): Promise<Partial<T>> {
		// Ready-check before throwing a PK error
		this.readyCheck();

		const table = insertOptions.table || this.table;

		if (!table) {
			throw new Error(
				'Query repository cannot insertOne without a table.'
			);
		}

		const schemaPrimaryKey = this.schema?.tables[table]?.primaryKey;
		insertOptions.primaryKey =
			insertOptions.primaryKey ||
			(typeof schemaPrimaryKey === 'string'
				? schemaPrimaryKey
				: undefined) ||
			this.identifiedBy;

		if (!insertOptions.primaryKey && !insertOptions.ignoreReturnId) {
			throw new Error(
				'insertOne() cannot determine PK to return. Pass a primaryKey argument or ignoreReturnId: true to suppress this safety. https://github.com/riao-project/riao-dbal/issues/4'
			);
		}

		const query = this.getQueryBuilder()
			.insert({
				table,
				...insertOptions,
				records: insertOptions.record,
			})
			.toDatabaseQuery();

		const { results } = await this.query(query);

		if (insertOptions.primaryKey && Array.isArray(results)) {
			return <any>results[0];
		}
		else {
			return {};
		}
	}

	/**
	 * Update items in the database
	 *
	 * @param updateOptions Update options
	 */
	public async update(updateOptions: UpdateOptions<T>): Promise<void> {
		const table = updateOptions.table || this.table;

		if (!table) {
			throw new Error(
				'Query repository cannot update() without a table.'
			);
		}

		const query = this.getQueryBuilder()
			.update({ table, ...updateOptions })
			.toDatabaseQuery();

		await this.query(query);
	}

	/**
	 * Atomically apply an arithmetic operation to a numeric column
	 * without a read-modify-write
	 *
	 * @param column Column name to update
	 * @param value Operand value
	 * @param op Math operator to apply
	 * @param options Update options (table, where clause)
	 */
	public async updateCalc(options: {
		table?: string;
		column: keyof T;
		op: MathToken;
		value: number;
		where?: Expression<T>;
	}): Promise<void> {
		const { column, value, op, table = this.table, where } = options;

		if (!table) {
			throw new Error(
				'Query repository cannot updateCalc() without a table.'
			);
		}

		const columnKey = column as string;
		const query = this.getQueryBuilder()
			.update({
				table,
				set: {
					[columnKey]: [Identifier(columnKey), op, value],
				},
				where,
			})
			.toDatabaseQuery();

		await this.query(query);
	}

	/**
	 * Atomically increment a numeric column without a read-modify-write
	 *
	 * @param column Column name to increment
	 * @param value Amount to increment by (default: 1)
	 * @param options Increment options (table, where clause)
	 */
	public async increment(options: {
		column: string;
		value?: number;
		table?: string;
		where?: Expression<any>;
	}): Promise<void> {
		await this.updateCalc({
			...options,
			value: options.value ?? 1,
			op: plus,
		});
	}

	/**
	 * Atomically decrement a numeric column without a read-modify-write
	 *
	 * @param column Column name to decrement
	 * @param value Amount to decrement by (default: 1)
	 * @param options Decrement options (table, where clause)
	 */
	public async decrement(options: {
		column: string;
		value?: number;
		table?: string;
		where?: Expression<any>;
	}): Promise<void> {
		return await this.updateCalc({
			...options,
			value: options.value ?? 1,
			op: minus,
		});
	}

	/**
	 * Set a variable
	 *
	 * @param setOptions
	 */
	public async set(setOptions: SetOptions): Promise<void> {
		const query = this.getQueryBuilder().set(setOptions).toDatabaseQuery();

		await this.query(query);
	}

	/**
	 * Delete items from the database
	 *
	 * @param deleteOptions Delete options
	 */
	public async delete(deleteOptions: DeleteOptions<T>): Promise<void> {
		const table = deleteOptions.table || this.table;

		if (!table) {
			throw new Error(
				'Query repository cannot update() without a table.'
			);
		}

		const query = this.getQueryBuilder()
			.delete({ table, ...deleteOptions })
			.toDatabaseQuery();

		await this.query(query);
	}
}
