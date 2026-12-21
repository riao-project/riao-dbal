# Naming conventions

These are recommended conventions for applications using @riao/dbal.

## Quick reference

| Type | Casing | Pluralization | Filename | Examples | Notes |
| --- | --- | --- | --- | --- | --- |
| Database instance | camelCase | Singular | `database/main/index.ts` | `maindb`, `auditLogDb` | `maindb` can be all lowercase |
| Database table | snake_case | Plural | 123-create-filing-cabinets-table.ts | `users`, `filing_cabinets`, `categories` | |
| Database column | snake_case | Singular or Plural | - | `name`, `display_name` | |
| Primary key | snake_case | Singular | - | `id` | |
| Foreign key | snake_case | Singular | - | `user_id`, `author_id` | |
| Junction table | snake_case | Plural | - | `user_roles` | |
| Timestamps | snake_case | Singular | - | `created_at`, `archived_at` | |
| Model | PascalCase | Singular | `user.ts` | `User` | |
| Query Repository | camelCase | Singular | `user-repo.ts` | `userRepo` | |
| Seed | PascalCase | Plural | `seed-demo-users.ts` | `SeedDemoUsers` | |

## Example

### Migration

`database/main/migrations/001-create-users-table.ts`
```ts
import { ColumnType, Migration } from '@riao/dbal';
import { BigIntKeyColumn, CreateTimestampColumn } from '@riao/dbal/column-pack';

export default class CreateUsersTable extends Migration {
  public override async up() {
    await this.ddl.createTable({
      name: 'users',
      columns: [
        BigIntKeyColumn,
        { name: 'display_name', type: ColumnType.VARCHAR, length: 255 },
        CreateTimestampColumn,
      ],
    });
  }

  public override async down() {
    await this.ddl.dropTable({ tables: 'users' });
  }
}
```

### Model Repository

`src/users/user.ts`
```ts
import { maindb } from '../../database/main';

export interface User {
  id: number;
  display_name: string;
  created_at: Date;
}

export const userRepo = maindb.getQueryRepository<User>({
  table: 'users',
});
```

### Model index

`src/users/index.ts`
```ts
export * from './user';
```

## Related Documentation

See also the [repository reference](../reference/repository/README.md), [record reference](../reference/record/README.md), and [column pack reference](../reference/column-pack/README.md).
