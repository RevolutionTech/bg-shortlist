import { setUpLocalDatabase } from "../db/local-setup";
import { testDatabaseUrl } from "./database";

export default async function setUpTestDatabase() {
  await setUpLocalDatabase(testDatabaseUrl(), { recreate: true });
}
