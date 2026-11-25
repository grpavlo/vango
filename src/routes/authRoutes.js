const { Router } = require('express');
const {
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
} = require('../controllers/authController');
const { authenticate } = require('../middlewares/auth');
const { profileSelfieOnly } = require('../middlewares/upload');

const router = Router();
router.post('/register', register);
router.post('/login', login);
router.post('/send-code', sendPhoneCode);
router.post('/verify-code', verifyPhoneCode);
router.get('/me', authenticate, profile);
const { authenticateDeletion, deleteAccount } = require('../controllers/accountDeletionController');
router.delete('/me', authenticateDeletion, deleteAccount);
router.post('/switch-to-admin', authenticate, switchToPortalAdmin);
router.put('/profile', authenticate, updateProfile);
router.post('/customer-profile', authenticate, profileSelfieOnly, updateCustomerProfile);
router.put('/role', authenticate, updateRole);
router.put('/push-token', authenticate, updatePushToken);
router.put('/push-consent', authenticate, updatePushConsent);
router.put('/driver-onboarding', authenticate, markDriverOnboardingSeen);

module.exports = router;
