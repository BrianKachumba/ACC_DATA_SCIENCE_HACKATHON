// Sends one test text and one test email with the keys in .env.local, and says in plain words what is
// wrong if one fails. Uses the app's own sending code.
//   npm run check:messages -- --phone 0700000002 --email you@example.com
import { config } from "dotenv";
import { cleanEmail, emailEnabled, sendEmail } from "../lib/notify/email";
import { kenyanMobile } from "../lib/sms/messages";
import { sendSms, smsEnabled } from "../lib/sms/send";

config({ path: ".env.local" });
config();
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

async function main() {
  const phone = arg("phone");
  const email = arg("email");
  if (!phone && !email) return console.log("Give a phone, an email or both:\n  npm run check:messages -- --phone 0700000002 --email you@example.com");

  if (phone) {
    const to = kenyanMobile(phone);
    const sandbox = (process.env.AT_USERNAME || "sandbox") === "sandbox";
    if (!smsEnabled()) console.log("✗ SMS: AT_API_KEY is not in .env.local.");
    else if (!to) console.log(`✗ SMS: ${phone} is not a Kenyan mobile number (07… or 01…).`);
    else {
      const r = await sendSms(to, "HakiLens test: if you can read this, text messages work.");
      if (r.ok) console.log(`✓ SMS sent to ${to}. ${sandbox ? "Look at the phone simulator: the sandbox never texts a real phone." : "Check the phone."}`);
      else {
        console.log(`✗ SMS failed: ${/Error$/.test(r.status) ? `could not reach Africa's Talking (${r.status}). Check the internet connection.` : r.status}`);
        if (r.status === "HTTP 401") console.log(`  The key does not belong to the username "${process.env.AT_USERNAME || "sandbox"}". For the sandbox, make the key INSIDE the sandbox app. A new key can also take a few minutes to start working.`);
      }
    }
  }

  if (email) {
    const to = cleanEmail(email);
    if (!emailEnabled()) console.log("✗ Email: BREVO_API_KEY and EMAIL_FROM must both be in .env.local.");
    else if (!to) console.log(`✗ Email: ${email} does not look like an email address.`);
    else {
      const r = await sendEmail(to, "HakiLens test email", "If you can read this, email from HakiLens works.");
      if (r.ok) console.log(`✓ Email accepted for ${to}. Look in the inbox, then in Spam.`);
      else {
        console.log(r.status.startsWith("HTTP") ? `✗ Email failed: ${r.status} (Brevo's reason is on the line above)` : `✗ Email failed: could not reach Brevo (${r.status}). Check the internet connection.`);
        if (r.status === "HTTP 401") console.log("  Either the key is wrong, or Brevo is blocking this computer's address: Brevo > Settings > Security > Authorized IPs > Deactivate blocking.");
        if (r.status === "HTTP 400") console.log("  Usually EMAIL_FROM is not a sender you have verified in Brevo.");
      }
    }
  }
}
main();
