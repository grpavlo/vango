const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/user');
const PortalAdmin = require('../models/portalAdmin');
const { UserRole } = require('../models/user');
const Group = require('../models/group');
const { JWT_SECRET } = require('../config');
const DriverProfile = require('../models/driverProfile');
const { getCompletedOrderCount, getRoleRating } = require('../utils/ratingStats');
const { sendSms } = require('../services/turbosms');
const {
  generateCode,
  set: setCode,
  verifyAndConsumeOrDev,
  normalizePhone,
  getDevAuthCode,
  getTestAuthCode,
} = require('../services/authCodes');
const { normalizePushTokens } = require('../utils/push');
const { isTestAccountPhone } = require('../services/authCodes');
const { prepareTestAccount, testAccountMetadata, identityChangeError } = require('../services/testAccount');
const { Op, fn, col, where } = require('sequelize');

const AUTH_TOKEN_EXPIRES_IN = '90d';
const PORTAL_ADMIN_TOKEN_EXPIRES_IN = '90d';
const ADMIN_PHONE_NUMBERS = new Set(['380979386433']);

function pathToUrl(p) {
  return p ? p.replace(/^.*[\\/]uploads[\\/]/, '/uploads/') : null;
}

function sanitizeSmsAppHash(hash) {
  if (typeof hash !== 'string') return '';
  const trimmed = hash.trim();
  if (!trimmed) return '';
  return /^[A-Za-z0-9+/_-]{11}$/.test(trimmed) ? trimmed : '';
}

async function detachPushTokensFromOtherUsers(tokens, currentUserId) {
  const tokenSet = new Set(normalizePushTokens(tokens));
  if (tokenSet.size === 0) return;

  const users = await User.findAll({
    where: {
      id: { [Op.ne]: currentUserId },
      pushToken: { [Op.ne]: null },
    },
  });

  await Promise.all(
    users.map(async (user) => {
      const currentTokens = normalizePushTokens(user.pushToken);
      const nextTokens = currentTokens.filter((item) => !tokenSet.has(item));
      if (nextTokens.length === currentTokens.length) return;

      user.pushToken = nextTokens.length ? JSON.stringify(nextTokens) : null;
      await user.save();
    })
  );
}

function buildLoginCodeSms(code, appHash) {
  const baseText = `${code} - код для входу в VanGo. Дійсний 5 хв.`;
  if (!appHash) return baseText;
  return `<#> ${baseText}\n${appHash}`;
}

function buildPhoneLookupVariants(phone) {
  const normalizedPhone = normalizePhone(phone);
  const variants = new Set([normalizedPhone]);

  if (normalizedPhone.startsWith('380') && normalizedPhone.length === 12) {
    variants.add(`0${normalizedPhone.slice(3)}`);
  }

  return [...variants];
}

function isAdminPhone(phone) {
  return ADMIN_PHONE_NUMBERS.has(normalizePhone(phone));
}

async function findLinkedPortalAdmin(user) {
  if (isTestAccountPhone(user.phone)) return null;
  const conditions = [];
  const email = String(user.email || '').trim().toLowerCase();

  if (email) {
    conditions.push({ email });
  }
  if (user.phone) {
    conditions.push({
      [Op.or]: buildPhoneLookupVariants(user.phone).map((phoneVariant) =>
        where(fn('regexp_replace', col('phone'), '[^0-9]', '', 'g'), phoneVariant)
      ),
    });
  }
  if (!conditions.length) return null;

  return PortalAdmin.findOne({
    where: {
      active: true,
      [Op.or]: conditions,
    },
    order: [['id', 'DESC']],
  });
}

function signPortalAdminToken(admin) {
  return jwt.sign(
    { portalAdminId: admin.id, type: 'portal-admin' },
    JWT_SECRET,
    { expiresIn: PORTAL_ADMIN_TOKEN_EXPIRES_IN }
  );
}

function isTechnicalDisplayName(value) {
  return /^(user|portal)_\d+@vango\.(phone|admin)$/i.test(String(value || '').trim());
}

function userDisplayName(user) {
  if (!user) return '';
  const profileName = [user.lastName, user.firstName, user.patronymic].filter(Boolean).join(' ').trim();
  const name = String(user.name || '').trim();
  if (name && !isTechnicalDisplayName(name)) return name;
  return profileName || user.phone || user.email || '';
}

function mapSmsErrorToMessage(error) {
  const text = String(error || '').toUpperCase();
  if (text.includes('INSUFFICIENTFUNDS') || text.includes('LOW_BALANCE') || text.includes('NOT_ENOUGH')) {
    return {
      status: 503,
      message: '\u0422\u0438\u043c\u0447\u0430\u0441\u043e\u0432\u043e \u043d\u0435 \u0432\u0434\u0430\u0454\u0442\u044c\u0441\u044f \u043d\u0430\u0434\u0456\u0441\u043b\u0430\u0442\u0438 SMS: \u043d\u0435\u0434\u043e\u0441\u0442\u0430\u0442\u043d\u0456\u0439 \u0431\u0430\u043b\u0430\u043d\u0441 SMS-\u0441\u0435\u0440\u0432\u0456\u0441\u0443.',
    };
  }
  if (text.includes('INVALID PHONE') || text.includes('INVALID RECIPIENT')) {
    return {
      status: 400,
      message: '\u0412\u043a\u0430\u0436\u0456\u0442\u044c \u043a\u043e\u0440\u0435\u043a\u0442\u043d\u0438\u0439 \u043d\u043e\u043c\u0435\u0440 \u0442\u0435\u043b\u0435\u0444\u043e\u043d\u0443.',
    };
  }
  if (text.includes('SMS SERVICE IS NOT CONFIGURED')) {
    return {
      status: 503,
      message: '\u0421\u0435\u0440\u0432\u0456\u0441 SMS \u0442\u0438\u043c\u0447\u0430\u0441\u043e\u0432\u043e \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u043d\u0438\u0439. \u0421\u043f\u0440\u043e\u0431\u0443\u0439\u0442\u0435 \u043f\u0456\u0437\u043d\u0456\u0448\u0435.',
    };
  }
  return {
    status: 500,
    message: '\u041d\u0435 \u0432\u0434\u0430\u043b\u043e\u0441\u044f \u043d\u0430\u0434\u0456\u0441\u043b\u0430\u0442\u0438 SMS. \u0421\u043f\u0440\u043e\u0431\u0443\u0439\u0442\u0435 \u043f\u0456\u0437\u043d\u0456\u0448\u0435.',
  };
}

function canUseDevSmsFallback() {
  return Boolean(getDevAuthCode());
}

function shouldSkipSmsInDev() {
  return process.env.DEV_SMS_BYPASS === '1' && canUseDevSmsFallback();
}

async function sendPhoneCode(req, res) {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const appHash = sanitizeSmsAppHash(req.body?.appHash);
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) {
    return res.status(400).send('Вкажіть коректний номер телефону');
  }
  const testCode = getTestAuthCode(phone);
  if (testCode) {
    return res.json({ sent: true, smsSkipped: true, devCode: testCode });
  }
  const devCode = getDevAuthCode();
  const skipSms = shouldSkipSmsInDev();
  const code = skipSms && devCode ? devCode : generateCode();
  setCode(phone, code);
  if (skipSms) {
    return res.json({
      sent: true,
      smsSkipped: true,
      devCode: code,
    });
  }
  const smsText = buildLoginCodeSms(code, appHash);
  const result = await sendSms(phone, smsText);
  if (!result.ok) {
    if (canUseDevSmsFallback()) {
      console.warn('[auth] SMS delivery failed; using local dev code fallback', {
        phone: digits.replace(/\d(?=\d{4})/g, '*'),
        error: result.error,
      });
      return res.json({
        sent: true,
        smsSkipped: true,
        devCode: code,
      });
    }
    const mapped = mapSmsErrorToMessage(result.error);
    return res.status(mapped.status).send(mapped.message);
  }
  res.json({ sent: true });
}

async function verifyPhoneCode(req, res) {
  const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) {
    return res.status(400).send('Вкажіть коректний номер телефону');
  }
  if (!code || code.length !== 6) {
    return res.status(400).send('Введіть 6-значний код');
  }
  if (!verifyAndConsumeOrDev(phone, code)) {
    return res.status(400).send('Невірний або прострочений код');
  }
  const phoneVariants = buildPhoneLookupVariants(phone);
  const phoneStr = phoneVariants[0];
  const shouldGrantAdmin = isAdminPhone(phone);
  let user = await User.findOne({
    where: {
      [Op.or]: phoneVariants.map((phoneVariant) =>
        where(fn('regexp_replace', col('phone'), '[^0-9]', '', 'g'), phoneVariant)
      ),
    },
    order: [['id', 'DESC']],
  });
  if (!user) {
    const emailPlaceholder = `user_${phoneStr}@vango.phone`;
    const hashed = await bcrypt.hash(require('crypto').randomBytes(32).toString('hex'), 10);
    user = await User.create({
      name: '',
      email: emailPlaceholder,
      password: hashed,
      phone: phoneStr,
      role: UserRole.BOTH,
      isAdmin: shouldGrantAdmin,
      isDispatcher: false,
    });
  } else if (shouldGrantAdmin && (!user.isAdmin || user.role === UserRole.ADMIN)) {
    user.isAdmin = true;
    if (user.role === UserRole.ADMIN) {
      user.role = UserRole.BOTH;
    }
    await user.save();
  }
  if (user.deletedAt || user.blocked) return res.status(403).send('Акаунт недоступний');
  const demo = await prepareTestAccount(user);
  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: AUTH_TOKEN_EXPIRES_IN });
  res.json({ token, id: user.id, role: user.role, isAdmin: user.isAdmin, ...testAccountMetadata(user, demo) });
}

async function register(req, res) {
  const { name, email, password, city, phone } = req.body;
  if (isTestAccountPhone(phone)) return res.status(400).send('Для тестового номера використайте вхід за телефоном');
  try {
    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashed, city, phone });
    res.json(user);
  } catch (err) {
    res.status(400).send('Помилка реєстрації');

  }
}

async function login(req, res) {
  const { email, password } = req.body;
  try {
    const user = await User.findOne({ where: { email } });
    if (!user) {
      res.status(400).send('Невірна електронна пошта або пароль');

      return;
    }
    const match = await bcrypt.compare(password, user.password);
    if (!match) {
      res.status(400).send('Невірна електронна пошта або пароль');

      return;
    }
    if (user.deletedAt || user.blocked) return res.status(403).send('Акаунт недоступний');
    const demo = await prepareTestAccount(user);
    const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: AUTH_TOKEN_EXPIRES_IN });
    res.json({ token, id: user.id, role: user.role, isAdmin: user.isAdmin, ...testAccountMetadata(user, demo) });
  } catch (err) {
    res.status(400).send('Помилка входу');

  }
}

// The field is excluded from the default scope, so read it explicitly.
async function isDriverOnboardingSeen(userId) {
  const row = await User.unscoped().findByPk(userId, { attributes: ['id', 'driverOnboardingSeenAt'] });
  return Boolean(row && row.driverOnboardingSeenAt);
}

async function profile(req, res) {
  const u = req.user;
  const demo = await prepareTestAccount(u);
  const group = u.groupId ? await Group.findByPk(u.groupId) : null;
  const [
    driverRating,
    customerRating,
    driverCompletedOrders,
    customerCompletedOrders,
    linkedPortalAdmin,
    driverOnboardingSeen,
  ] = await Promise.all([
    getRoleRating(u.id, UserRole.DRIVER),
    getRoleRating(u.id, UserRole.CUSTOMER),
    getCompletedOrderCount(u.id, UserRole.DRIVER),
    getCompletedOrderCount(u.id, UserRole.CUSTOMER),
    findLinkedPortalAdmin(u),
    isDriverOnboardingSeen(u.id),
  ]);
  res.json({
    ...testAccountMetadata(u, demo),
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isAdmin: u.isAdmin,
    isDispatcher: u.isDispatcher,
    groupId: u.groupId,
    group,
    firstName: u.firstName,
    lastName: u.lastName,
    patronymic: u.patronymic,
    selfiePhoto: u.selfiePhoto,
    city: u.city,
    rating: u.rating,
    driverRating,
    customerRating,
    driverCompletedOrders,
    customerCompletedOrders,
    hasPortalAdminAccess: Boolean(linkedPortalAdmin),
    blocked: u.blocked,
    pushConsent: u.pushConsent,
    driverOnboardingSeen,
  });
}

async function switchToPortalAdmin(req, res) {
  const admin = await findLinkedPortalAdmin(req.user);
  if (!admin) {
    return res.status(404).send('Адміністратора для цього користувача не знайдено');
  }

  res.json({
    token: signPortalAdminToken(admin),
    admin: {
      id: admin.id,
      name: userDisplayName(req.user) || admin.name,
      email: admin.email,
      phone: admin.phone,
      firstName: req.user.firstName,
      lastName: req.user.lastName,
      patronymic: req.user.patronymic,
      selfiePhoto: req.user.selfiePhoto || null,
      linkedUser: {
        id: req.user.id,
        name: userDisplayName(req.user),
        email: req.user.email,
        phone: req.user.phone,
        firstName: req.user.firstName,
        lastName: req.user.lastName,
        patronymic: req.user.patronymic,
        selfiePhoto: req.user.selfiePhoto,
        role: req.user.role,
        isAdmin: req.user.isAdmin,
        blocked: req.user.blocked,
      },
      isPortalAdmin: true,
    },
  });
}

function isValidEmail(email) {
  return email && typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

async function updateProfile(req, res) {
  const body = req.body || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const identityError = identityChangeError(req.user, phone, email);
  if (identityError) return res.status(400).send(identityError);

  if (!name) {
    return res.status(400).send('Вкажіть ПІБ');
  }
  if (!phone) {
    return res.status(400).send('Вкажіть номер телефону');
  }

  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) {
    return res.status(400).send('Некоректний номер телефону');
  }

  if (email && !isValidEmail(email)) {
    return res.status(400).send('Некоректна електронна адреса');
  }
  if (email) {
    const existing = await User.findOne({ where: { email } });
    if (existing && existing.id !== req.user.id) {
      return res.status(400).send('Ця електронна адреса вже використовується');
    }
  }

  try {
    req.user.name = name;
    req.user.phone = phone;
    if (email) req.user.email = email;
    await req.user.save();
    res.json({
      id: req.user.id,
      name: req.user.name,
      phone: req.user.phone,
      email: req.user.email,
      role: req.user.role,
      isAdmin: req.user.isAdmin,
      groupId: req.user.groupId,
    });
  } catch (err) {
    res.status(400).send('Не вдалося оновити профіль');
  }
}

async function updateCustomerProfile(req, res) {
  const body = req.body || {};
  const firstName = typeof body.firstName === 'string' ? body.firstName.trim() : '';
  const lastName = typeof body.lastName === 'string' ? body.lastName.trim() : '';
  const patronymic = typeof body.patronymic === 'string' ? body.patronymic.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const identityError = identityChangeError(req.user, phone, email);
  if (identityError) return res.status(400).send(identityError);

  const fullName = [lastName, firstName, patronymic].filter(Boolean).join(' ');
  if (!fullName && !req.user.name) {
    return res.status(400).send('Вкажіть ім\'я, прізвище або по-батькові');
  }
  if (!phone) {
    return res.status(400).send('Вкажіть номер телефону');
  }
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) {
    return res.status(400).send('Некоректний номер телефону');
  }
  if (email && !isValidEmail(email)) {
    return res.status(400).send('Некоректна електронна адреса');
  }
  if (email) {
    const existing = await User.findOne({ where: { email } });
    if (existing && existing.id !== req.user.id) {
      return res.status(400).send('Ця електронна адреса вже використовується');
    }
  }

  try {
    const user = req.user;
    if (fullName) {
      user.name = fullName;
      user.firstName = firstName || null;
      user.lastName = lastName || null;
      user.patronymic = patronymic || null;
    }
    user.phone = phone;
    if (email) user.email = email;
    if (req.file?.path) {
      user.selfiePhoto = pathToUrl(req.file.path);
    }
    await user.save();

    const driverProfile = await DriverProfile.findOne({ where: { userId: user.id } });
    if (driverProfile) {
      if (fullName) driverProfile.fullName = fullName;
      if (req.file?.path) driverProfile.selfiePhoto = pathToUrl(req.file.path);
      await driverProfile.save();
    }

    res.json({
      id: user.id,
      name: user.name,
      phone: user.phone,
      firstName: user.firstName,
      lastName: user.lastName,
      patronymic: user.patronymic,
      selfiePhoto: user.selfiePhoto,
      email: user.email,
      role: user.role,
      isAdmin: user.isAdmin,
      groupId: user.groupId,
    });
  } catch (err) {
    res.status(400).send('Не вдалося оновити профіль');
  }
}

async function updateRole(req, res) {
  const role = req.body && req.body.role;
  if (!role || ![UserRole.DRIVER, UserRole.CUSTOMER, UserRole.BOTH].includes(role)) {
    res.status(400).send('Invalid role');

    return;
  }
  const demo = await prepareTestAccount(req.user);
  req.user.role = role;
  await req.user.save();
  const driverOnboardingSeen = await isDriverOnboardingSeen(req.user.id);
  res.json({ role: req.user.role, isAdmin: req.user.isAdmin, ...testAccountMetadata(req.user, demo), driverOnboardingSeen });
}

// Idempotent: the first timestamp is kept on repeated calls.
async function markDriverOnboardingSeen(req, res) {
  await User.unscoped().update(
    { driverOnboardingSeenAt: new Date() },
    { where: { id: req.user.id, driverOnboardingSeenAt: null } }
  );
  res.json({ driverOnboardingSeen: true });
}

async function updatePushToken(req, res) {
  const token = req.body && req.body.token;
  if (!token) return res.status(400).send('Token required');
  const incomingTokens = normalizePushTokens(token);
  await detachPushTokensFromOtherUsers(incomingTokens, req.user.id);
  const tokens = normalizePushTokens([...normalizePushTokens(req.user.pushToken), ...incomingTokens]);
  req.user.pushToken = JSON.stringify(tokens.slice(-5));
  await req.user.save();
  res.sendStatus(204);
}

async function updatePushConsent(req, res) {
  const consent = !!(req.body && req.body.consent);
  req.user.pushConsent = consent;
  await req.user.save();
  res.json({ pushConsent: req.user.pushConsent });
}

module.exports = {
  register,
  login,
  sendPhoneCode,
  verifyPhoneCode,
  profile,
  switchToPortalAdmin,
  updateProfile,
  updateCustomerProfile,
  updateRole,
  updatePushToken,
  updatePushConsent,
  markDriverOnboardingSeen,
};
