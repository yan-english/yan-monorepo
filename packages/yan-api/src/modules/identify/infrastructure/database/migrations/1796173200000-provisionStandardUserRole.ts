import { randomUUID } from 'crypto';
import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProvisionStandardUserRole1796173200000
  implements MigrationInterface
{
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO roles (id, name, description)
       VALUES ($1, 'User', 'Standard registration role')
       ON CONFLICT (name) DO NOTHING`,
      [randomUUID()],
    );
  }

  public async down(): Promise<void> {
    // Keep the role and any account links created since provisioning.
  }
}
