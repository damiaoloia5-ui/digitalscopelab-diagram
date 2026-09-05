import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()
try {
  const j = await prisma.$queryRawUnsafe('PRAGMA journal_mode=WAL')
  console.log('journal:', JSON.stringify(j))
} catch (e) {
  console.log('error:', String(e).slice(0, 300))
}
await prisma.$disconnect()
