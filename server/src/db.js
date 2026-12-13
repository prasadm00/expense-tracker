import mongoose from 'mongoose';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Retries so a briefly unreachable database (or a cold start) does not crash the app on boot.
export async function connectDb(uri, attempts = 5) {
  mongoose.set('strictQuery', true);
  for (let i = 1; ; i++) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
      return;
    } catch (e) {
      if (i >= attempts) throw e;
      console.error(`Database connection failed (attempt ${i}/${attempts}), retrying...`);
      await sleep(2000 * i);
    }
  }
}
