import type { Product } from "./types";

export function productTopic(product: Product): "fan" | "backpack" | "pet-water" | "bicycle-mount" | "other" {
  const { name } = product;
  if (/风扇|風扇|\b(?:fan|ventilator)\b|扇風機/i.test(name)) return "fan";
  if (/背包|双肩包|雙肩包|backpack|rucksack|リュック/i.test(name)) return "backpack";
  if (/宠物.{0,8}饮水|寵物.{0,8}飲水|猫咪.{0,8}饮水|猫.{0,4}饮水|狗.{0,4}饮水|(?:pet|cat|dog).{0,22}(?:water|fountain)/i.test(name)) return "pet-water";
  if (/自行車.{0,8}手機支架|(?:自行车|单车).{0,8}手机支架|(?:bike|bicycle).{0,20}phone.{0,12}(?:mount|holder)|(?:fahrrad).{0,20}(?:handy|smartphone).{0,15}halter/i.test(name)) return "bicycle-mount";
  return "other";
}
