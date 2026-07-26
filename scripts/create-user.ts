// Create or update an application user.
//
//   npx tsx scripts/create-user.ts <email> <name> <ADMIN|REVIEWER|SALES_USER>
//
// The password is read from the PASSWORD environment variable rather than argv,
// because argv is visible to every process on the machine and lands in shell
// history:
//
//   PASSWORD='...' npx tsx scripts/create-user.ts ops@oriplast.com "Ops" ADMIN

import { prisma } from "../src/lib/prisma";
import { isRole, ROLES } from "../src/lib/auth";
import { hashPassword, passwordProblems } from "../src/lib/password";

async function main() {
  const [email, name, role] = process.argv.slice(2);
  const password = process.env.PASSWORD;

  if (!email || !name || !role) {
    console.error("Usage: PASSWORD='...' npx tsx scripts/create-user.ts <email> <name> <role>");
    console.error(`Roles: ${ROLES.join(" | ")}`);
    process.exit(1);
  }
  if (!isRole(role)) {
    console.error(`Unknown role '${role}'. Expected one of: ${ROLES.join(", ")}`);
    process.exit(1);
  }
  if (!password) {
    console.error("Set the PASSWORD environment variable (keeping it out of argv and shell history).");
    process.exit(1);
  }

  const problems = passwordProblems(password);
  if (problems.length) {
    console.error(`Password ${problems.join(", ")}.`);
    process.exit(1);
  }

  if (!process.env.SESSION_SECRET) {
    console.warn(
      "\nWarning: SESSION_SECRET is not set, so authentication is NOT enforced and this user cannot sign in.\n" +
        "Generate one and add it to .env:  node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"\n"
    );
  }

  const { hash, salt } = hashPassword(password);
  const normalised = email.trim().toLowerCase();

  const user = await prisma.appUser.upsert({
    where: { email: normalised },
    update: { name, role, passwordHash: hash, passwordSalt: salt, active: true },
    create: { email: normalised, name, role, passwordHash: hash, passwordSalt: salt },
  });

  console.log(`User ${user.email} (${user.role}) saved.`);
  const admins = await prisma.appUser.count({ where: { role: "ADMIN", active: true } });
  if (admins === 0) console.warn("There is no active ADMIN — nobody can approve enrichment or change settings.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
