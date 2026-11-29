import { Builder } from './builder';
import { SqlBuilder } from './sql-builder';
import { DatabaseQueryOptions } from '../database';
import { ColumnType } from '../column';

export abstract class StatementBuilder extends Builder {
	protected sql: SqlBuilder;
	protected columnTypes: Record<ColumnType, string> = ColumnType;

	public constructor() {
		super();

		this.sql = new (this.getSqlType())();
	}

	protected getSqlType(): typeof SqlBuilder {
		return SqlBuilder;
	}

	public getColumnTypes(): Record<ColumnType, string> {
		return this.columnTypes;
	}

	public override toDatabaseQuery(): DatabaseQueryOptions {
		return this.sql.toDatabaseQuery();
	}

	public appendBuilder(builder: Builder) {
		const q = builder.toDatabaseQuery();
		this.sql.append(q.sql);
		this.sql.appendParams(q.params ?? []);
	}

	public disablePlaceholders(): this {
		this.sql.disablePlaceholders();

		return this;
	}

	public enablePlaceholders(): this {
		this.sql.enablePlaceholders();

		return this;
	}
}
