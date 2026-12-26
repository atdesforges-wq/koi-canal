import type { Metadata } from "next";

export const metadata: Metadata = { title: "Support · Koi Canal", description: "Get help with Koi Canal, report a name, or have a score removed." };

export default function Support() {
  return (
    <main className="page">
      <p><a href="/">Koi Canal</a></p>
      <h1>Support</h1>
      <p>Email <a href="mailto:admin@prettythingsonline.com">admin@prettythingsonline.com</a> with a question or a problem. If something went wrong, tell us which device you use and what happened.</p>

      <h2>Report a name</h2>
      <p>Offensive names aren’t allowed on the score list. If you see one, report it in the iPhone or iPad app, or email us the name and its score. We act on reports within 24 hours.</p>

      <h2>Have a score removed</h2>
      <p>Email us the name and the score, and we will take it off the list within 24 hours.</p>

      <h2>How to play</h2>
      <ul>
        <li>Swipe anywhere to steer the koi, or use the arrows under the board. On a computer, use the arrow keys or WASD.</li>
        <li>Eat every grain of rice to reach the next pond, and don’t let the turtles catch you.</li>
        <li>Eat a lotus to send the turtles into their shells. Then you can knock them home for points.</li>
      </ul>

      <h2>My score didn’t save</h2>
      <p>The game needs an internet connection when it starts and when you save. A game that starts offline can’t go on the list.</p>

      <p><a href="/privacy">Privacy policy</a></p>
    </main>
  );
}
