const { Op } = require('sequelize');
const OrderResponse = require('../models/orderResponse');

// Fetch once per list; never use a competing or unconfirmed driver's ETA.
async function attachSelectedDriverArrivalEta(orders) {
  const selected = orders.filter((order) => order.driverId && ['ACCEPTED', 'PENDING'].includes(order.status));
  const responses = selected.length ? await OrderResponse.findAll({
    attributes: ['orderId', 'driverId', 'arrivalEta'],
    where: { orderId: { [Op.in]: selected.map((order) => order.id) }, status: 'CONFIRMED' },
    order: [['id', 'DESC']],
    raw: true,
  }) : [];
  const byDriver = new Map();
  for (const response of responses) {
    const key = `${response.orderId}:${response.driverId}`;
    if (!byDriver.has(key)) byDriver.set(key, response.arrivalEta || null);
  }
  for (const order of orders) {
    order.selectedDriverArrivalEta = selected.includes(order)
      ? byDriver.get(`${order.id}:${order.driverId}`) || null : null;
  }
  return orders;
}

module.exports = { attachSelectedDriverArrivalEta };
