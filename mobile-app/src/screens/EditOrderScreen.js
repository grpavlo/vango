import React from "react";
import OrderFormScreen from "./OrderFormScreen";

// Редагування: та сама форма, що й створення, заповнена даними замовлення.
export default function EditOrderScreen({ route, navigation }) {
  return <OrderFormScreen mode="edit" order={route.params.order} navigation={navigation} />;
}
