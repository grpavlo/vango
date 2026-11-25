const { DataTypes, Model } = require('sequelize');
const db = require('../config/db');
const Group = require('./group');

const UserRole = {
  DRIVER: 'DRIVER',
  CUSTOMER: 'CUSTOMER',
  ADMIN: 'ADMIN',
  BOTH: 'BOTH',
};

// Internal client state: never serialize it into other users' payloads.
const PRIVATE_ATTRIBUTES = ['driverOnboardingSeenAt'];

class User extends Model {
  toJSON() {
    const json = super.toJSON();
    for (const key of PRIVATE_ATTRIBUTES) delete json[key];
    return json;
  }
}

User.init(
  {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
    },
    deletedAt: { type: DataTypes.DATE, allowNull: true },
    name: { type: DataTypes.STRING, allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    password: { type: DataTypes.STRING, allowNull: false },
    role: {
      type: DataTypes.ENUM(...Object.values(UserRole)),
      allowNull: false,
      defaultValue: UserRole.BOTH,
    },
    rating: { type: DataTypes.FLOAT, defaultValue: 5 },
    isDispatcher: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    isAdmin: { type: DataTypes.BOOLEAN, defaultValue: false },
    blocked: { type: DataTypes.BOOLEAN, defaultValue: false },
    groupId: { type: DataTypes.INTEGER.UNSIGNED },
    city: { type: DataTypes.STRING },
    phone: { type: DataTypes.STRING },
    firstName: { type: DataTypes.STRING },
    lastName: { type: DataTypes.STRING },
    patronymic: { type: DataTypes.STRING },
    selfiePhoto: { type: DataTypes.STRING },
    pushToken: { type: DataTypes.STRING },
    pushConsent: { type: DataTypes.BOOLEAN, defaultValue: false },
    balance: { type: DataTypes.FLOAT, defaultValue: 0 },
    driverOnboardingSeenAt: { type: DataTypes.DATE, allowNull: true },
  },
  {
    sequelize: db,
    modelName: 'user',
    // Also covers nested includes, which are serialized without User#toJSON.
    // Read the field explicitly via User.unscoped().
    defaultScope: { attributes: { exclude: PRIVATE_ATTRIBUTES } },
  }
);

Group.hasMany(User, { foreignKey: 'groupId', as: 'users' });
User.belongsTo(Group, { foreignKey: 'groupId', as: 'group' });

module.exports = User;
module.exports.UserRole = UserRole;
