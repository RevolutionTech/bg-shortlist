export {};

// Creates the test organizer in the LOCAL Supabase. Sign-up is off, so this uses the admin API.
// It refuses to run against any host except localhost.
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function requiredVariable(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy server/.env.example to server/.env.`);
  return value;
}

async function createTestOrganizer() {
  const supabaseUrl = requiredVariable("SUPABASE_URL");
  if (!LOCAL_HOSTS.has(new URL(supabaseUrl).hostname)) {
    throw new Error("Refusing to create a test organizer outside localhost.");
  }

  const serviceRoleKey = requiredVariable("LOCAL_SUPABASE_SERVICE_ROLE_KEY");
  const email = requiredVariable("TEST_ORGANIZER_EMAIL");
  const password = requiredVariable("TEST_ORGANIZER_PASSWORD");

  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`,
    },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });

  if (response.ok) {
    console.log(`Created the test organizer ${email}.`);
  } else if (response.status === 422) {
    console.log(`The test organizer ${email} already exists.`);
  } else {
    throw new Error(
      `Creating the test organizer failed: ${response.status} ${await response.text()}`,
    );
  }
}

await createTestOrganizer();
