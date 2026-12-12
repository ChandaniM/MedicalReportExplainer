/** A user account as stored (users/<email hash>.json). Never sent to the client. */
export interface StoredUser {
  id: string;
  email: string;
  /** bcrypt hash; the password itself is never stored. */
  passwordHash: string;
  createdAt: string;
}

/** What the API shares about the logged-in user. */
export interface PublicUser {
  id: string;
  email: string;
}

/** Contents of a report's `<id>.owner.json`: who may open it. */
export interface ReportOwner {
  userId: string;
}
