import React from "react";
import OrderFormScreen from "./OrderFormScreen";

// Вкладка «Створити»: спільна форма замовлення в режимі створення.
export default function CreateOrderScreen({ navigation }) {
  return <OrderFormScreen mode="create" navigation={navigation} />;
}
