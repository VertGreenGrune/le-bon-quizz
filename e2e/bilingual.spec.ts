import { expect, test, devices } from '@playwright/test';
import { CLASSIC_DEMO_QUIZ } from '@lbq/shared';

/**
 * T70: « 🇬🇧 Bilingue FR / EN ». The host turns it on in the start dialog: the TV shows the demo
 * quiz in French with the English under it. One phone picks English on the join screen, the other
 * stays in French; both play the first question and get their screens in their language.
 */
test('bilingual TV, one phone in English and one in French', async ({ browser }) => {
  const hostContext = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const host = await hostContext.newPage();
  await host.goto('/');
  await host.getByRole('button', { name: 'Animer une partie (démo)' }).click();
  await host.getByTestId('bilingual-option').check();
  await host.getByRole('button', { name: '▶ Lancer' }).click();
  await expect(host).toHaveURL(/\/host\/\d{6}$/);
  const pin = new URL(host.url()).pathname.split('/').pop()!;
  await expect(host.getByTestId('lobby-quiz-title')).toContainText(CLASSIC_DEMO_QUIZ.title);
  await expect(host.getByTestId('lobby-quiz-title')).toContainText(CLASSIC_DEMO_QUIZ.titleEn!);

  // ---- Phones: Jane picks English, Jean stays in French ----
  const jane = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage();
  await jane.goto(`/join?pin=${pin}`);
  await jane.getByTestId('lang-en').click();
  await jane.getByPlaceholder('Your nickname').fill('Jane');
  await jane.getByRole('button', { name: 'Enter' }).click();
  await expect(jane.getByText("You're in!")).toBeVisible();
  await expect(jane.getByTestId('phone-quiz-title')).toHaveText(
    `Quiz : ${CLASSIC_DEMO_QUIZ.titleEn}`,
  );

  const jean = await (await browser.newContext({ ...devices['Pixel 7'] })).newPage();
  await jean.goto(`/join?pin=${pin}`);
  await jean.getByPlaceholder('Ton pseudo').fill('Jean');
  await jean.getByRole('button', { name: 'Entrer' }).click();
  await expect(jean.getByText('Tu es dans la partie !')).toBeVisible();

  // ---- The question: French + English on the TV, short bilingual labels ----
  await host.getByRole('button', { name: 'Commencer · Start' }).click();
  const heading = host.getByRole('heading', { name: /Quelle est la capitale de la France/ });
  // Reading time (QUESTION_INTRO): the question is already in both languages.
  await expect(host.getByTestId('intro-progress')).toBeVisible();
  await expect(heading.getByTestId('bi-en')).toHaveText('What is the capital of France?');
  await expect(host.getByTestId('intro-progress')).toBeVisible();
  await expect(heading).toBeVisible();
  await expect(heading.getByTestId('bi-en')).toHaveText('What is the capital of France?');
  await expect(host.getByRole('button', { name: 'Passer · Skip' })).toBeVisible();

  // ---- Answers: each phone in its language ----
  await jean.getByRole('button', { name: 'Réponse ◆' }).click(); // Paris (right)
  await expect(jean.getByText('Réponse envoyée !')).toBeVisible();
  await jane.getByRole('button', { name: 'Answer ▲' }).click(); // Lyon (wrong)
  await expect(jane.getByText('Wrong!')).toBeVisible();
  await expect(jean.getByText('Correct !')).toBeVisible();
  // The language can be switched at any time from the header.
  await jean.getByTestId('lang-toggle').click();
  await expect(jean.getByText('Correct!')).toBeVisible();
});
