import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Koi Canal", description: "What Koi Canal keeps about you, and how to have it removed." };

export default function Privacy() {
  return (
    <main className="page">
      <p><a href="/">Koi Canal</a></p>
      <h1>Privacy policy</h1>
      <p>In effect from December 27, 2026. It covers the Koi Canal app for iPhone and iPad and the game at koi.tethadam.com, both published by Pretty Things Online Inc.</p>
      <p>You can play without an account. There are no ads, no analytics and no tracking, and we don’t sell your data.</p>

      <h2>If you save a score</h2>
      <p>We store the name you type, your score, the pond you reached, and the time. The name and score are public: anyone who opens the game can see the top scores. Use a nickname rather than your full name.</p>
      <p>We keep a saved score until it is removed. To have yours removed, see below.</p>

      <h2>While you play</h2>
      <ul>
        <li>Each game gets a random number, so that its score can be checked. It isn’t linked to you. It is deleted when the score is saved, or about a day later.</li>
        <li>When you save a score, the game sends your steering so that our server can check the score. The steering isn’t kept.</li>
        <li>Your IP address is held in the server’s memory for a short time to limit how many requests one connection can make. It isn’t written to our database.</li>
      </ul>

      <h2>If you report a name</h2>
      <p>We store which score was reported, when, and a code made from your IP address. The code lets us count each connection once. It doesn’t show your address, and it is deleted after about 30 days.</p>

      <h2>On your device</h2>
      <p>Your best score, your sound setting and the last name you used are saved on your device. Deleting the app, or clearing the site’s data in your browser, removes them.</p>

      <h2>Game Center</h2>
      <p>If you are signed in to Game Center, the iPhone and iPad app sends your scores to Apple for its leaderboard, where other players can see them with your Game Center nickname. Apple handles that data under its own privacy policy. We don’t copy it to our server. A score that couldn’t be sent waits on your device, with your Game Center player ID, until it can be. You can play without Game Center.</p>

      <h2>Companies that help run the game</h2>
      <ul>
        <li>Cloudflare delivers the game and protects it, and InterServer hosts our server. Both handle your IP address to do that.</li>
        <li>Apple provides the App Store and TestFlight. If you have chosen to share app data with developers, Apple may send us crash reports and usage figures.</li>
      </ul>

      <h2>Removing your data</h2>
      <p>Email <a href="mailto:admin@prettythingsonline.com">admin@prettythingsonline.com</a> with the name and score you want removed. You can also ask what we hold about you. We use your email only to answer you.</p>

      <h2>Children</h2>
      <p>The game doesn’t ask for anyone’s age or contact details. If a child has put personal details in a name, email us and we will remove it.</p>

      <h2>Changes</h2>
      <p>If this policy changes, the new version will be on this page with a new date.</p>
    </main>
  );
}
