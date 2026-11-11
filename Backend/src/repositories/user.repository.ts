import type { Queryable } from '../db/pool.js';
import type { PublicUser, Sex, UserWithHash } from '../types/models.js';

interface UserRow {
  id: string;
  email: string;
  name: string;
  sex: Sex | null;
  date_of_birth: string | null;
  created_at: Date;
  password_hash: string;
}

const PUBLIC_COLUMNS = 'id, email, name, sex, date_of_birth, created_at';

/**
 * Maps a database row to the public user shape.
 * @param row - A users row
 * @returns The public user
 */
function toPublicUser(row: Omit<UserRow, 'password_hash'>): PublicUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    sex: row.sex,
    dateOfBirth: row.date_of_birth,
    createdAt: row.created_at.toISOString(),
  };
}

export interface NewUser {
  email: string;
  passwordHash: string;
  name: string;
  sex: Sex | null;
  dateOfBirth: string | null;
}

/**
 * Inserts a user and records consent at the current time.
 * @param db - Pool or transaction client
 * @param user - The new user's fields; the email must already be lower-cased
 * @returns The created user, or null if the email is already registered
 */
export async function createUser(db: Queryable, user: NewUser): Promise<PublicUser | null> {
  const { rows } = await db.query<UserRow>(
    `INSERT INTO users (email, password_hash, name, sex, date_of_birth, consent_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (email) DO NOTHING
     RETURNING ${PUBLIC_COLUMNS}`,
    [user.email, user.passwordHash, user.name, user.sex, user.dateOfBirth],
  );
  return rows[0] ? toPublicUser(rows[0]) : null;
}

/**
 * Finds a user by email, including the password hash, for login.
 * @param db - Pool or transaction client
 * @param email - Lower-cased email
 * @returns The user with hash, or null
 */
export async function findUserByEmail(db: Queryable, email: string): Promise<UserWithHash | null> {
  const { rows } = await db.query<UserRow>(`SELECT ${PUBLIC_COLUMNS}, password_hash FROM users WHERE email = $1`, [email]);
  const row = rows[0];
  return row ? { ...toPublicUser(row), passwordHash: row.password_hash } : null;
}

/**
 * Finds a user by id.
 * @param db - Pool or transaction client
 * @param id - User id
 * @returns The public user, or null
 */
export async function findUserById(db: Queryable, id: string): Promise<PublicUser | null> {
  const { rows } = await db.query<UserRow>(`SELECT ${PUBLIC_COLUMNS} FROM users WHERE id = $1`, [id]);
  return rows[0] ? toPublicUser(rows[0]) : null;
}

/**
 * Deletes a user. Reports, results, explanations and jobs go with it (ON DELETE CASCADE).
 * @param db - Pool or transaction client
 * @param id - User id
 */
export async function deleteUser(db: Queryable, id: string): Promise<void> {
  await db.query('DELETE FROM users WHERE id = $1', [id]);
}
