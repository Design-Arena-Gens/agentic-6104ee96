import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const categories = [
    {
      name: "Суши",
      description: "Фирменные роллы и суши",
      items: [
        {
          name: "Филадельфия",
          description: "Лосось, сливочный сыр, авокадо",
          price: 520,
        },
        {
          name: "Калифорния",
          description: "Краб, огурец, икра масаго",
          price: 480,
        },
      ],
    },
    {
      name: "Горячие блюда",
      description: "Авторские блюда от шефа",
      items: [
        {
          name: "Стейк рибай",
          description: "300 г мраморной говядины",
          price: 1450,
        },
        {
          name: "Паста с трюфелем",
          description: "Паста тальятелле с трюфельным соусом",
          price: 720,
        },
      ],
    },
    {
      name: "Напитки",
      description: "Горячие и холодные напитки",
      items: [
        {
          name: "Матча латте",
          description: "Матча, молоко, мед",
          price: 260,
        },
        {
          name: "Лимонад маракуйя",
          description: "Свежий лимонад с маракуйей",
          price: 240,
        },
      ],
    },
  ];

  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.cartItem.deleteMany();
  await prisma.menuItem.deleteMany();
  await prisma.category.deleteMany();

  for (const category of categories) {
    await prisma.category.create({
      data: {
        name: category.name,
        description: category.description,
        items: {
          create: category.items,
        },
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
    console.log("Seed completed");
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
