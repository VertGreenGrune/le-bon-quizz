import { expect, test, devices, type Page } from '@playwright/test';
import { CLASSIC_DEMO_QUIZ, type Question } from '@lbq/shared';
import { answerOnPhone } from './answers';

/**
 * « 📱 Sans TV » (T69): no TV. The host creates the game on a phone, joins it as a player and
 * drives it from the bar at the bottom of their phone; a 2nd phone (small iPhone SE) joins with
 * the PIN of the host's QR code. Every phone shows the question, the choices written on the
 * buttons, the reveal and the ranking.
 */
const QUESTIONS = 3; // MCQ, vrai / faux, MCQ: then « Terminer »

test('« Sans TV »: the host plays from a phone, a 2nd phone joins with the QR code', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  // ---- The host's phone creates the game, then joins it ----
  const hostContext = await browser.newContext({ ...devices['Pixel 7'] });
  const alice = await hostContext.newPage();
  await alice.goto('/host/new?screen=phones');
  await expect(alice).toHaveURL(/\/join\?pin=\d{6}&host=1$/);
  const pin = new URL(alice.url()).searchParams.get('pin')!;
  await expect(alice.getByTestId('host-phone-hint')).toBeVisible();
  await alice.getByPlaceholder('Ton pseudo').fill('Alice');
  await alice.getByRole('button', { name: 'Entrer' }).click();
  await expect(alice).toHaveURL(/\/play$/);
  await expect(alice.getByTestId('phone-pin')).toHaveText(pin);
  await expect(alice.getByTestId('phone-qr')).toBeVisible();
  await expect(alice.getByTestId('host-main')).toHaveText('▶ Commencer');

  // ---- A 2nd phone joins (what the QR code opens) ----
  const bobContext = await browser.newContext({ ...devices['iPhone SE'] });
  const bob = await bobContext.newPage();
  const bobFrames: string[] = [];
  bob.on('websocket', (ws) =>
    ws.on('framereceived', (f) => bobFrames.push(typeof f.payload === 'string' ? f.payload : '')),
  );
  await bob.goto(`/join?pin=${pin}`);
  await expect(bob.getByTestId('host-phone-hint')).toHaveCount(0);
  await bob.getByPlaceholder('Ton pseudo').fill('Bob');
  await bob.getByRole('button', { name: 'Entrer' }).click();
  await expect(bob).toHaveURL(/\/play$/);
  await expect(bob.getByTestId('phone-pin')).toHaveText(pin);
  // Only the host has the controls.
  await expect(bob.getByTestId('host-bar')).toHaveCount(0);
  await expect(alice.getByRole('button', { name: 'Bob' })).toBeVisible();
  await expect(bob.getByRole('button', { name: 'Alice' })).toBeVisible();

  await alice.getByTestId('host-main').click();

  for (let q = 0; q < QUESTIONS; q++) {
    const question = CLASSIC_DEMO_QUIZ.questions[q]! as Extract<
      Question,
      { type: 'MCQ' | 'TRUE_FALSE' }
    >;
    // Intro: the question itself, big, on both phones.
    for (const phone of [alice, bob])
      await expect(phone.getByTestId('phone-question')).toHaveText(question.text);

    // Answering: the question in a strip, the choices written on the buttons.
    const framesBefore = bobFrames.length;
    for (const phone of [alice, bob]) {
      await expect(phone.getByTestId('question-strip')).toContainText(question.text);
      for (const choice of question.choices)
        await expect(phone.getByRole('button', { name: /^Réponse / })).toContainText([choice.text]);
    }
    // Nothing on Bob's phone tells the answer before the reveal.
    const early = bobFrames.slice(framesBefore).join('\n');
    expect(early).not.toContain('isCorrect');
    expect(early).not.toContain('correctIndexes');

    await answerOnPhone(alice, question, 'right');
    await answerOnPhone(bob, question, 'wrong');

    // Reveal: each phone's result + what the TV would show (the choices with their counts).
    await expect(alice.getByRole('heading', { name: 'Correct !' })).toBeVisible();
    await expect(bob.getByRole('heading', { name: 'Raté !' })).toBeVisible();
    for (const phone of [alice, bob])
      await expect(phone.getByTestId('phone-reveal')).toContainText(
        question.choices.find((c) => c.isCorrect)!.text,
      );

    // The host goes on from their phone: the ranking, then the next question.
    await alice.getByTestId('host-main').click(); // Suivant → classement
    await expect(bob.getByTestId('phone-leaderboard')).toContainText('Alice');
    await expect(bob.getByTestId('phone-leaderboard')).toContainText('Bob');
    if (q === 0) {
      // The QR code again during the game (a player whose phone died comes back with it).
      await alice.getByRole('button', { name: 'Montrer le QR code' }).click();
      await expect(alice.getByTestId('invite-dialog').getByTestId('phone-pin')).toHaveText(pin);
      await expect(alice.getByTestId('invite-dialog').getByTestId('phone-qr')).toBeVisible();
      await alice.getByRole('button', { name: 'Fermer' }).click();
      await expect(alice.getByTestId('invite-dialog')).toHaveCount(0);
      await expect(bob.getByRole('button', { name: 'Montrer le QR code' })).toHaveCount(0);
    }
    if (q < QUESTIONS - 1) await alice.getByTestId('host-main').click();
  }

  // ---- The host ends the game ----
  await alice.getByRole('button', { name: 'Terminer', exact: true }).click();
  await alice.getByRole('button', { name: 'Terminer la partie' }).click();
  for (const phone of [alice, bob] as Page[])
    await expect(phone.getByRole('heading', { name: 'Partie terminée' })).toBeVisible();
});
