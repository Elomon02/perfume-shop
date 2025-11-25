// db/models.js
import { Sequelize, DataTypes } from 'sequelize';
import dotenv from 'dotenv';

dotenv.config();

// === SEQUELIZE ULANISH ===
export const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  process.env.DB_PASS,
  {
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    dialect: 'postgres',
    logging: false,
    define: {
      timestamps: true,
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  }
);

// === MODELLAR ===
export const Product = sequelize.define('Product', {
  id: { 
    type: DataTypes.INTEGER, 
    primaryKey: true, 
    autoIncrement: true 
  },
  name: { 
    type: DataTypes.STRING(255), 
    allowNull: false 
  },
  image: { 
    type: DataTypes.TEXT, 
    allowNull: true,
    defaultValue: null
  },
  
  category: {
    type: DataTypes.STRING(50),
    allowNull: false,
    defaultValue: "other",   // Erkak / Ayol / Unisex / Flacon
  },

  is_top: { 
    type: DataTypes.BOOLEAN, 
    defaultValue: false 
  },
  stock: { 
    type: DataTypes.INTEGER, 
    defaultValue: 0, 
    allowNull: false 
  },
});

export const Order = sequelize.define('Order', {
  id: { 
    type: DataTypes.INTEGER, 
    primaryKey: true, 
    autoIncrement: true 
  },
  user_data: { 
    type: DataTypes.JSONB, 
    allowNull: false 
  },
  items: { 
    type: DataTypes.JSONB, 
    allowNull: false 
  },
  status: { 
    type: DataTypes.STRING(20), 
    defaultValue: 'new' 
  },
});

// === ALOQALAR (Many-to-Many) ===
Order.belongsToMany(Product, {
  through: 'OrderItems',
  foreignKey: 'order_id',
  otherKey: 'product_id',
  as: 'products',
});

Product.belongsToMany(Order, {
  through: 'OrderItems',
  foreignKey: 'product_id',
  otherKey: 'order_id',
  as: 'orders',
});

export const syncDatabase = async () => {
  await sequelize.sync({ alter: false }); // MUHIM: false qilindi!
  console.log('Baza tayyor (hech narsa o‘chirilmadi)');
};

// === OPERATORLAR – TO'G'IRLANDI ===
export { Op } from 'sequelize'; // BU QATOR BO'LIShI KERAK!

// === DEFAULT EXPORT ===
export default sequelize;