import { db, type CubieAttempt } from "@/db/database";

export async function recordCubieAttempt(
  input: Omit<CubieAttempt, "id">,
): Promise<number | undefined> {
  return db.cubieAttempts.add(input);
}
