import 'dotenv/config';
import { prisma } from './client';
import { seed } from './seed';

seed()
  .then(() => prisma.$disconnect())
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exitCode = 1;
  });
