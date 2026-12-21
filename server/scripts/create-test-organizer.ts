export {};

// Creates the test organizer in the LOCAL Supabase. Sign-up is off, so this uses the admin API.
// It refuses to run against any host except localhost.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function requiredVariable(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy server/.env.example to server/.env.`);
  return value;
}

// Supabase refuses to create a user with an ID or email that is taken. Deleting users here
// could remove someone's data, so the script only says what to do.
async function checkExistingOrganizerId(
  supabaseUrl: string,
  headers: Record<string, string>,
  email: string,
  organizerUserId: string,
) {
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users/${organizerUserId}`, {
    headers,
  });
  if (response.ok) {
    const user = (await response.json()) as { email?: string };
    if (user.email === email) {
      console.log(`The test organizer ${email} already exists with ID ${organizerUserId}.`);
      return;
    }
  }
  const listResponse = await fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1000`, {
    headers,
  });
  const { users = [] } = listResponse.ok
    ? ((await listResponse.json()) as { users?: { id: string; email?: string }[] })
    : {};
  const existing = users.find((user) => user.email === email);
  throw new Error(
    existing
      ? `The user ${email} already exists with ID ${existing.id}, not ${organizerUserId}. ` +
          `Set ORGANIZER_USER_ID=${existing.id} in server/.env, or delete that user in the local Supabase and run this command again. The script never deletes users.`
      : `Creating the test organizer failed: the ID ${organizerUserId} is taken by another user. Choose another ORGANIZER_USER_ID.`,
  );
}

async function createTestOrganizer() {
  const supabaseUrl = requiredVariable("SUPABASE_URL");
  if (!LOCAL_HOSTS.has(new URL(supabaseUrl).hostname)) {
    throw new Error("Refusing to create a test organizer outside localhost.");
  }

  const serviceRoleKey = requiredVariable("LOCAL_SUPABASE_SERVICE_ROLE_KEY");
  const email = requiredVariable("TEST_ORGANIZER_EMAIL");
  const password = requiredVariable("TEST_ORGANIZER_PASSWORD");
  const organizerUserId = requiredVariable("ORGANIZER_USER_ID");
  const adminHeaders = {
    "Content-Type": "application/json",
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
  };

  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ id: organizerUserId, email, password, email_confirm: true }),
  });

  if (response.ok) {
    console.log(`Created the test organizer ${email} with ID ${organizerUserId}.`);
  } else if (response.status === 422) {
    await checkExistingOrganizerId(supabaseUrl, adminHeaders, email, organizerUserId);
  } else {
    throw new Error(
      `Creating the test organizer failed: ${response.status} ${await response.text()}`,
    );
  }
}

await createTestOrganizer();
