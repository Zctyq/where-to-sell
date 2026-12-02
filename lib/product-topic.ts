import type { Product } from "./types";

export function productTopic(product: Product): "fan" | "backpack" | "pet-water" | "other" {
  const { name } = product;
  if (/风扇|風扇|\b(?:fan|ventilator)\b|扇風機/i.test(name)) return "fan";
  if (/背包|双肩包|雙肩包|backpack|rucksack|リュック/i.test(name)) return "backpack";
  if (/宠物.{0,8}饮水|寵物.{0,8}飲水|猫咪.{0,8}饮水|猫.{0,4}饮水|狗.{0,4}饮水|(?:pet|cat|dog).{0,22}(?:water|fountain)/i.test(name)) return "pet-water";
  return "other";
}
