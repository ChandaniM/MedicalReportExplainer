/** The logged-in user. Mirrors the backend PublicUser. */
export interface User {
  id: string;
  email: string;
}

/** What the login and sign-up forms send. */
export interface Credentials {
  email: string;
  password: string;
}
