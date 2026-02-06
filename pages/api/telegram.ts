import type { NextApiRequest, NextApiResponse } from "next";
import { DeliveryType } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import {
  buildCartKeyboard,
  buildCategoryKeyboard,
  buildDeliveryKeyboard,
  buildMenuKeyboard,
  buildQuantityKeyboard,
  callTelegram,
  currency,
  formatCartSummary,
  notifyAdmin,
  sendMainMenu,
  sendPhoneRequest,
} from "@/lib/telegram";

async function ensureUser(telegramId: number) {
  const user = await prisma.user.upsert({
    where: { telegramId: telegramId.toString() },
    update: {},
    create: {
      telegramId: telegramId.toString(),
    },
  });
  return user;
}

async function handleStart(chatId: number, telegramId: number) {
  const user = await ensureUser(telegramId);
  if (!user.phoneNumber) {
    await sendPhoneRequest(chatId, "Добро пожаловать! Отправьте номер телефона для регистрации.");
  } else {
    await sendMainMenu(chatId);
  }
}

async function handleContact(chatId: number, telegramId: number, phone: string) {
  await prisma.user.upsert({
    where: { telegramId: telegramId.toString() },
    update: { phoneNumber: phone },
    create: {
      telegramId: telegramId.toString(),
      phoneNumber: phone,
    },
  });

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: "Спасибо! Теперь выберите раздел меню.",
  });
  await sendMainMenu(chatId);
}

async function showCategories(chatId: number) {
  const categories = await prisma.category.findMany({
    orderBy: { id: "asc" },
  });

  if (categories.length === 0) {
    await callTelegram("sendMessage", {
      chat_id: chatId,
      text: "Категории меню пока не настроены.",
    });
    return;
  }

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: "Выберите категорию:",
    reply_markup: {
      inline_keyboard: buildCategoryKeyboard(categories),
    },
  });
}

async function showMenuItems(chatId: number, categoryId: number) {
  const category = await prisma.category.findUnique({
    where: { id: categoryId },
    include: { items: { orderBy: { id: "asc" } } },
  });

  if (!category || category.items.length === 0) {
    await callTelegram("sendMessage", {
      chat_id: chatId,
      text: "В этой категории пока нет блюд.",
    });
    return;
  }

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: `Категория: ${category.name}`,
    reply_markup: {
      inline_keyboard: buildMenuKeyboard(category.items),
    },
  });
}

async function showQuantitySelector(chatId: number, itemId: number) {
  const item = await prisma.menuItem.findUnique({ where: { id: itemId } });
  if (!item) {
    await callTelegram("sendMessage", {
      chat_id: chatId,
      text: "Блюдо не найдено.",
    });
    return;
  }

  const description = item.description ? `\n${item.description}` : "";
  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: `${item.name} — ${currency(item.price)}${description}\nВыберите количество:`,
    reply_markup: {
      inline_keyboard: buildQuantityKeyboard(itemId),
    },
  });
}

async function addToCart(telegramId: number, itemId: number, quantity: number) {
  const user = await ensureUser(telegramId);
  await prisma.cartItem.upsert({
    where: {
      userId_itemId: {
        userId: user.id,
        itemId,
      },
    },
    update: {
      quantity: {
        increment: quantity,
      },
    },
    create: {
      userId: user.id,
      itemId,
      quantity,
    },
  });
}

async function showCart(chatId: number, telegramId: number) {
  const user = await ensureUser(telegramId);
  const cart = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: { item: true },
  });

  const message = formatCartSummary(
    cart.map((entry) => ({ item: entry.item, quantity: entry.quantity })),
  );

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: message,
    reply_markup: {
      inline_keyboard: buildCartKeyboard(cart.length > 0),
    },
  });
}

async function clearCart(telegramId: number) {
  const user = await ensureUser(telegramId);
  await prisma.cartItem.deleteMany({ where: { userId: user.id } });
}

async function createOrder(chatId: number, telegramId: number, deliveryType: DeliveryType) {
  const user = await ensureUser(telegramId);
  const cartItems = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: { item: true },
  });

  if (cartItems.length === 0) {
    await callTelegram("sendMessage", {
      chat_id: chatId,
      text: "Корзина пуста.",
    });
    return;
  }

  const total = cartItems.reduce((sum, entry) => sum + entry.item.price * entry.quantity, 0);

  const order = await prisma.order.create({
    data: {
      userId: user.id,
      totalAmount: total,
      deliveryType,
      items: {
        create: cartItems.map((entry) => ({
          itemId: entry.itemId,
          itemName: entry.item.name,
          quantity: entry.quantity,
          price: entry.item.price,
        })),
      },
    },
    include: {
      items: true,
    },
  });

  await prisma.cartItem.deleteMany({ where: { userId: user.id } });

  const lines = order.items.map(
    (entry) => `${entry.itemName} × ${entry.quantity} — ${currency(entry.price * entry.quantity)}`,
  );
  lines.push(`Итого: ${currency(total)}`);
  const phone = user.phoneNumber ?? "не указан";
  const delivery = deliveryType === DeliveryType.PICKUP ? "Самовывоз" : "Доставка";

  await notifyAdmin(
    [
      "Новый заказ",
      `Пользователь: ${telegramId}`,
      `Телефон: ${phone}`,
      `Тип: ${delivery}`,
      "Позиции:",
      ...lines,
    ].join("\n"),
  );

  await callTelegram("sendMessage", {
    chat_id: chatId,
    text: "Заказ отправлен администратору. В ближайшее время с вами свяжутся!",
  });
  await sendMainMenu(chatId);
}

async function handleCallback(update: any) {
  const callback = update.callback_query;
  if (!callback) return;

  const chatId = callback.message?.chat.id;
  const telegramId = callback.from?.id;
  if (!chatId || !telegramId) return;

  const data: string = callback.data ?? "";
  const [action, param, extra] = data.split(":");

  await callTelegram("answerCallbackQuery", {
    callback_query_id: callback.id,
  });

  switch (action) {
    case "menu":
      await showCategories(chatId);
      break;
    case "category":
      await showMenuItems(chatId, Number(param));
      break;
    case "item":
      await showQuantitySelector(chatId, Number(param));
      break;
    case "add":
      await addToCart(telegramId, Number(param), Number(extra ?? 1));
      await callTelegram("sendMessage", {
        chat_id: chatId,
        text: "Добавлено в корзину!",
      });
      break;
    case "cart":
      await showCart(chatId, telegramId);
      break;
    case "checkout":
      await callTelegram("sendMessage", {
        chat_id: chatId,
        text: "Выберите способ получения заказа:",
        reply_markup: {
          inline_keyboard: buildDeliveryKeyboard(),
        },
      });
      break;
    case "delivery":
      if (param === "PICKUP" || param === "DELIVERY") {
        const delivery = DeliveryType[param as keyof typeof DeliveryType];
        await createOrder(chatId, telegramId, delivery);
      }
      break;
    case "clear":
      await clearCart(telegramId);
      await callTelegram("sendMessage", {
        chat_id: chatId,
        text: "Корзина очищена.",
      });
      break;
    default:
      await callTelegram("sendMessage", {
        chat_id: chatId,
        text: "Неизвестная команда.",
      });
  }
}

async function handleMessage(update: any) {
  const message = update.message;
  if (!message) return;

  const chatId = message.chat.id;
  const telegramId = message.from?.id;
  if (!telegramId) return;

  if (message.contact?.phone_number) {
    if (message.contact.user_id === telegramId) {
      await handleContact(chatId, telegramId, message.contact.phone_number);
    } else {
      await callTelegram("sendMessage", {
        chat_id: chatId,
        text: "Пожалуйста, отправьте свой собственный номер телефона.",
      });
    }
    return;
  }

  const text = (message.text ?? "").trim();
  if (text === "/start") {
    await handleStart(chatId, telegramId);
  } else if (text.toLowerCase() === "меню") {
    await showCategories(chatId);
  } else if (text.toLowerCase() === "корзина") {
    await showCart(chatId, telegramId);
  } else {
    await sendMainMenu(chatId);
  }
}

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "1mb",
    },
  },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.status(200).json({ ok: true });
    return;
  }

  const update = req.body;

  try {
    if (update?.message) {
      await handleMessage(update);
    } else if (update?.callback_query) {
      await handleCallback(update);
    }
  } catch (error) {
    console.error("Telegram webhook error", error);
  }

  res.status(200).json({ ok: true });
}
