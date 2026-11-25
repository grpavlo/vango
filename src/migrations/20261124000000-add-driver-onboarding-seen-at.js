'use strict';
// Existing drivers must not see the first-login onboarding: the backfill runs only
// when the column is added, so a repeated `up` never marks new drivers as seen.
module.exports = {
  async up(q, S) {
    await q.sequelize.transaction(async (transaction) => {
      const options = { transaction };
      const users = await q.describeTable('users', options);
      if (users.driverOnboardingSeenAt) return;
      await q.addColumn('users', 'driverOnboardingSeenAt', { type: S.DATE, allowNull: true }, options);
      const tables = await q.showAllTables(options);
      const driverSigns = [`users.role = 'DRIVER'`];
      if (tables.includes('DriverProfiles')) {
        driverSigns.push('EXISTS (SELECT 1 FROM "DriverProfiles" dp WHERE dp."userId" = users.id)');
      }
      if (tables.includes('orders')) {
        driverSigns.push('EXISTS (SELECT 1 FROM orders o WHERE o."driverId" = users.id)');
      }
      // Deleted accounts are immutable (guard_deleted_user trigger).
      const alive = users.deletedAt ? ' AND users."deletedAt" IS NULL' : '';
      // The App Review test account gets a synthetic driver profile at startup; it is
      // not a real driver and must still see the onboarding. Same normalization as
      // normalizePhone/TEST_AUTH_PHONE in src/services/authCodes.js.
      const digits = `regexp_replace(COALESCE(users.phone, ''), '\\D', '', 'g')`;
      const notTestAccount = `(CASE WHEN ${digits} LIKE '0%' THEN '38' || ${digits}
        WHEN ${digits} LIKE '38%' THEN ${digits} ELSE '38' || ${digits} END) <> '380000000001'`;
      await q.sequelize.query(
        `UPDATE users SET "driverOnboardingSeenAt" = NOW()
          WHERE "driverOnboardingSeenAt" IS NULL${alive} AND ${notTestAccount}
            AND (${driverSigns.join(' OR ')})`,
        options
      );
    });
  },
  async down(q) {
    const users = await q.describeTable('users');
    if (users.driverOnboardingSeenAt) await q.removeColumn('users', 'driverOnboardingSeenAt');
  },
};
