import { ColumnOptions, ColumnType } from '../../column';

export const LastLoginTimestampColumn: ColumnOptions = {
	name: 'last_logged_in_at',
	type: ColumnType.TIMESTAMP,
	required: false,
};