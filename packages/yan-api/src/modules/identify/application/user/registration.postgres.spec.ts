/// <reference types="jest" />

import { randomUUID } from 'crypto';
import { Cache } from '@nestjs/cache-manager';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { SnakeNamingStrategy } from 'typeorm-naming-strategies';
import { createRegistrationTestApp } from '../../../../../test/registration-test-app';
import { Role } from '../../domain/entities/role';
import { STANDARD_USER_ROLE } from '../../domain/standard-role';
import { Id } from '../../domain/value-objects/id.vo';
import { PermissionEntity } from '../../infrastructure/database/entities/permission.entity';
import { RolePermissionEntity } from '../../infrastructure/database/entities/role-permission.entity';
import { RoleEntity } from '../../infrastructure/database/entities/role.entity';
import { UserRoleEntity } from '../../infrastructure/database/entities/user-role.entity';
import { UserEntity } from '../../infrastructure/database/entities/user.entity';
import { CreateUserTable1723806390359 } from '../../infrastructure/database/migrations/1723806390359-createUserTable';
import { CreateRoleTable1723806420524 } from '../../infrastructure/database/migrations/1723806420524-createRoleTable';
import { CreatePermissionTable1723806433525 } from '../../infrastructure/database/migrations/1723806433525-createPermissionTable';
import { CreateRolePermissionTable1723806448190 } from '../../infrastructure/database/migrations/1723806448190-createRolePermissionTable';
import { CreateUserRoleTable1723806460423 } from '../../infrastructure/database/migrations/1723806460423-createUserRoleTable';
import { ProvisionStandardUserRole1796173200000 } from '../../infrastructure/database/migrations/1796173200000-provisionStandardUserRole';
import { AddUserNames1796259600000 } from '../../infrastructure/database/migrations/1796259600000-addUserNames';
import { PermissionRepository } from '../../infrastructure/database/repositories/permission.repository';
import { RoleRepository } from '../../infrastructure/database/repositories/role.repository';
import { UserRepository } from '../../infrastructure/database/repositories/user.repository';
import CreatePermissions from '../../infrastructure/database/seeds/permission.seeder';
import CreateRoles from '../../infrastructure/database/seeds/role.seeder';
import SeedBootstrapUser from '../../infrastructure/database/seeds/user.seeder';

const databaseUrl = process.env.YAN_REGISTRATION_TEST_DATABASE_URL;
const describePostgres = databaseUrl ? describe : describe.skip;

describePostgres('registration with disposable PostgreSQL', () => {
  const originalMigrations = [
    CreateUserTable1723806390359,
    CreateRoleTable1723806420524,
    CreatePermissionTable1723806433525,
    CreateRolePermissionTable1723806448190,
    CreateUserRoleTable1723806460423,
  ];
  const allMigrations = [
    ...originalMigrations,
    ProvisionStandardUserRole1796173200000,
    AddUserNames1796259600000,
  ];
  const newAccount = {
    email: 'new-registration@example.test',
    password: 'SyntheticRegistrationPassword123',
    intent: 'register',
  };
  const schemas: string[] = [];
  const connections: DataSource[] = [];
  let control: DataSource;
  let database: DataSource;
  let users: UserRepository;
  let roles: RoleRepository;
  let app: INestApplication;

  async function createSchema() {
    const name = `yan_registration_${randomUUID().replace(/-/g, '')}`;
    await control.query(`CREATE SCHEMA "${name}"`);
    schemas.push(name);
    return name;
  }

  async function openSchema(schema: string, migrations = allMigrations) {
    const connection = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      schema,
      extra: { options: `-c search_path=${schema},public` },
      installExtensions: false,
      connectTimeoutMS: 5_000,
      entities: [
        UserEntity,
        UserRoleEntity,
        RoleEntity,
        RolePermissionEntity,
        PermissionEntity,
      ],
      migrations,
      namingStrategy: new SnakeNamingStrategy(),
    });
    connections.push(connection);
    await connection.initialize();
    const [session] = await connection.query('SELECT current_schema() AS name');
    if (session.name !== schema) {
      throw new Error('Registration tests require an isolated schema');
    }
    return connection;
  }

  async function seedBootstrap(dataSource: DataSource) {
    await new CreatePermissions().run(dataSource);
    await new CreateRoles().run(dataSource);
    await new SeedBootstrapUser().run(dataSource);
  }

  async function roleLinks(dataSource: DataSource, email: string) {
    return dataSource.query(
      `SELECT roles.name FROM users
       JOIN user_roles ON user_roles.user_id = users.id
       JOIN roles ON roles.id = user_roles.role_id
       WHERE users.email = $1`,
      [email],
    );
  }

  beforeAll(async () => {
    control = new DataSource({
      type: 'postgres',
      url: databaseUrl,
      installExtensions: false,
      connectTimeoutMS: 5_000,
    });
    await control.initialize();
    database = await openSchema(await createSchema());
    await database.runMigrations();
    users = new UserRepository(database.getRepository(UserEntity));
    roles = new RoleRepository(
      database.getRepository(RoleEntity),
      new PermissionRepository(database.getRepository(PermissionEntity)),
    );
    const cache = { get: jest.fn(), set: jest.fn() } as unknown as Cache;
    app = await createRegistrationTestApp(users, roles, cache);
  }, 20_000);

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await app?.close();
    try {
      for (const connection of connections) {
        if (connection.isInitialized) await connection.destroy();
      }
      for (const schema of schemas) {
        await control.query(`DROP SCHEMA "${schema}" CASCADE`);
      }
    } finally {
      if (control?.isInitialized) await control.destroy();
    }
  });

  it('provisions one unprivileged User on a fresh database and keeps bootstrap Admin', async () => {
    await seedBootstrap(database);
    const standard = await roles.findByName(STANDARD_USER_ROLE);
    expect(standard.getPermissions()).toEqual([]);
    expect(
      await database
        .getRepository(RoleEntity)
        .countBy({ name: STANDARD_USER_ROLE }),
    ).toBe(1);
    expect((await roles.findByName('Admin')).getPermissions()).not.toHaveLength(
      0,
    );
    expect(await roleLinks(database, 'admin@gmail.com')).toEqual([
      { name: 'Admin' },
    ]);
  });

  it('preserves existing accounts and links through upgrade, migration reversal and replay', async () => {
    const schema = await createSchema();
    const previous = await openSchema(schema, originalMigrations);
    await previous.runMigrations();
    await new CreatePermissions().run(previous);
    await new CreateRoles().run(previous);
    await previous.query(
      "INSERT INTO users (id, email, password, salt) VALUES ('legacy-account', 'legacy@example.test', 'legacy-hash', 'legacy-salt')",
    );
    await previous.query(
      "INSERT INTO user_roles (user_id, role_id) SELECT 'legacy-account', id FROM roles WHERE name = 'Admin'",
    );
    const priorAccounts = await previous.query(
      'SELECT id, email FROM users ORDER BY id',
    );
    const priorLinks = await previous.query(
      'SELECT id, user_id, role_id FROM user_roles ORDER BY id',
    );
    await previous.destroy();

    const upgraded = await openSchema(schema);
    await upgraded.runMigrations();
    expect(
      await upgraded.query('SELECT first_name, last_name FROM users'),
    ).toEqual([{ first_name: null, last_name: null }]);
    const standard = await upgraded
      .getRepository(RoleEntity)
      .findOneByOrFail({ name: STANDARD_USER_ROLE });
    expect(
      await upgraded.query('SELECT id, email FROM users ORDER BY id'),
    ).toEqual(priorAccounts);
    expect(
      await upgraded.query(
        'SELECT id, user_id, role_id FROM user_roles ORDER BY id',
      ),
    ).toEqual(priorLinks);
    expect(
      await upgraded.query(
        'SELECT id FROM role_permissions WHERE role_id = $1',
        [standard.id],
      ),
    ).toEqual([]);

    // Give the provisioned role a reference so the reversal exercises its data-preservation promise.
    await upgraded.query(
      'INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)',
      [priorAccounts[0].id, standard.id],
    );
    const allLinks = await upgraded.query(
      'SELECT id, user_id, role_id FROM user_roles ORDER BY id',
    );
    await upgraded.undoLastMigration();
    await upgraded.undoLastMigration();
    expect(
      await upgraded.getRepository(RoleEntity).findOneBy({ id: standard.id }),
    ).toEqual(standard);
    await upgraded.runMigrations();

    expect(
      await upgraded.query('SELECT id, email FROM users ORDER BY id'),
    ).toEqual(priorAccounts);
    expect(
      await upgraded.query(
        'SELECT id, user_id, role_id FROM user_roles ORDER BY id',
      ),
    ).toEqual(allLinks);
    expect(
      await upgraded
        .getRepository(RoleEntity)
        .findBy({ name: STANDARD_USER_ROLE }),
    ).toEqual([standard]);
  });

  it('preserves a preexisting User role with its grants for operator resolution', async () => {
    const schema = await createSchema();
    const previous = await openSchema(schema, originalMigrations);
    await previous.runMigrations();
    const id = 'preexisting-role';
    await previous.query(
      "INSERT INTO roles (id, name, description) VALUES ($1, 'User', 'Existing role')",
      [id],
    );
    await previous.query(
      `INSERT INTO permissions (id, name, client, server) VALUES ('existing-grant', 'Existing grant', '[]', '[]')`,
    );
    const [grant] = await previous.query(
      "INSERT INTO role_permissions (role_id, permission_id) VALUES ($1, 'existing-grant') RETURNING id",
      [id],
    );
    await previous.destroy();

    const upgraded = await openSchema(schema);
    await upgraded.runMigrations();
    expect(
      await upgraded
        .getRepository(RoleEntity)
        .findOneBy({ name: STANDARD_USER_ROLE }),
    ).toMatchObject({
      id,
      description: 'Existing role',
    });
    expect(
      await upgraded.query(
        'SELECT id FROM role_permissions WHERE role_id = $1',
        [id],
      ),
    ).toEqual([grant]);
  });

  it('commits a single user and role link when two registrations race for one email', async () => {
    const findByEmail = users.findByEmail.bind(users);
    let lookedUp = 0;
    let release: () => void;
    const bothRead = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest.spyOn(users, 'findByEmail').mockImplementation(async (email) => {
      const result = await findByEmail(email).finally(() => {
        if (++lookedUp === 2) release();
      });
      await bothRead;
      return result;
    });

    const responses = await Promise.all([
      request(app.getHttpServer())
        .post('/api/users')
        .send(newAccount)
        .timeout({ deadline: 4_000 }),
      request(app.getHttpServer())
        .post('/api/users')
        .send(newAccount)
        .timeout({ deadline: 4_000 }),
    ]).finally(release);
    expect(responses.map((response) => response.status).sort()).toEqual([
      201, 409,
    ]);
    expect(
      await database
        .getRepository(UserEntity)
        .countBy({ email: newAccount.email }),
    ).toBe(1);
    expect(await roleLinks(database, newAccount.email)).toEqual([
      { name: STANDARD_USER_ROLE },
    ]);
  });

  it('persists trimmed Unicode names with the standard role', async () => {
    const email = 'names@example.test';
    await request(app.getHttpServer())
      .post('/api/users')
      .send({
        ...newAccount,
        email,
        firstName: '  Bình ',
        lastName: ' Nguyễn ',
      })
      .expect(201);
    expect(await users.findByEmail(email)).toMatchObject({
      firstName: 'Bình',
      lastName: 'Nguyễn',
    });
    expect(await roleLinks(database, email)).toEqual([
      { name: STANDARD_USER_ROLE },
    ]);
  });

  it('rolls back the account when its verified role ID is no longer available at save time', async () => {
    const standard = await roles.findByName(STANDARD_USER_ROLE);
    const staleRole = new Role(
      new Id(randomUUID()),
      standard.getName(),
      standard.getDescription(),
      [],
    );
    jest.spyOn(roles, 'findByName').mockResolvedValueOnce(staleRole);
    const email = 'registration-rollback@example.test';
    const linksBefore = await database.getRepository(UserRoleEntity).count();

    await request(app.getHttpServer())
      .post('/api/users')
      .send({ ...newAccount, email })
      .expect(503, {
        code: '503',
        message: 'Registration is temporarily unavailable',
        data: null,
      });

    expect(await database.getRepository(UserEntity).countBy({ email })).toBe(0);
    expect(await database.getRepository(UserRoleEntity).count()).toBe(
      linksBefore,
    );
  });
});
