import Head from "next/head";

export default function HomePage() {
  return (
    <>
      <Head>
        <title>Бот ресторана</title>
        <meta
          name="description"
          content="Телеграм бот ресторана с корзиной и уведомлением администратора"
        />
      </Head>
      <main>
        <h1>Бот ресторана</h1>
        <p>
          Этот проект разворачивает Telegram-бота ресторана с заказами, корзиной и
          уведомлением администратора.
        </p>

        <section>
          <h2>Webhook</h2>
          <ul>
            <li>URL: <code>/api/telegram</code></li>
            <li>Поддерживает контакт, каталог, корзину и оформление заказа.</li>
          </ul>
        </section>

        <section>
          <h2>Настройка</h2>
          <ol>
            <li>Создайте бота и получите токен через @BotFather.</li>
            <li>
              Установите переменные окружения <code>TELEGRAM_BOT_TOKEN</code> и
              <code>ADMIN_CHAT_ID</code>.
            </li>
            <li>
              Выполните <code>npx prisma migrate deploy</code> и
              <code>npm run prisma:seed</code>.
            </li>
          <li>
            Свяжите webhook:
            <code>
              {`curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \\\n-H "Content-Type: application/json" \\\n-d '{\"url\":\"https://agentic-6104ee96.vercel.app/api/telegram\"}'`}
            </code>
          </li>
          </ol>
        </section>
      </main>
    </>
  );
}
