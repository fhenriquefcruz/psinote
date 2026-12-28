import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { assertNoPageHorizontalOverflow, registerSyntheticUser } from './helpers/auth.js';

const assertA11y = async (page) => {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .exclude('.Toastify')
    .analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map((node) => node.target)])).toEqual([]);
};

const localDate = (page, offset = 0) =>
  page.evaluate((days) => {
    const date = new Date();
    date.setDate(date.getDate() + days);
    const pad = (value) => String(value).padStart(2, '0');
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }, offset);

const configureFee = async (page) => {
  await page.goto('settings');
  await page.getByLabel('Valor padrão da sessão (R$)').fill('150,00');
  await page.getByLabel('Chave Pix').fill('pix@example.test');
  await page.getByRole('button', { name: 'Salvar Alterações' }).click();
  await expect(page.getByText('Perfil atualizado com sucesso!')).toBeVisible();
};

const createPatient = async (page, { name, birthDate, guardian = null }) => {
  await page.goto('patients/new');
  await page.getByLabel('Nome completo').fill(name);
  await page.getByLabel('Data de nascimento').fill(birthDate);
  if (guardian) {
    await page.getByLabel('Nome do responsável').fill(guardian);
    await page.getByLabel('WhatsApp do responsável').fill('(65) 98888-0000');
  } else {
    await page.getByLabel('WhatsApp', { exact: true }).fill('(65) 99999-0000');
    await page.getByLabel('CPF', { exact: true }).fill('52998224725');
  }
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
};

const schedule = async (page, { patient, date, time = '09:00' }) => {
  await page.goto('agenda');
  await page.getByRole('button', { name: 'Novo agendamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo agendamento' });
  await dialog.getByLabel('Paciente').selectOption({ label: patient });
  await dialog.getByLabel('Data').fill(date);
  await dialog.getByLabel('Horário').fill(time);
  await dialog.locator('button[type="submit"]').click();
  await expect(dialog).toBeHidden();
};

test('appointment becomes charge, payment and receipt', async ({ page }) => {
  await registerSyntheticUser(page);
  await configureFee(page);
  await createPatient(page, { name: 'Ana Sintética', birthDate: '1990-05-10' });
  await schedule(page, { patient: 'Ana Sintética', date: await localDate(page) });

  await page.getByRole('button', { name: 'Realizado', exact: true }).first().click();
  await expect(page.getByText('Cobrança de R$ 150,00 criada.')).toBeVisible();

  await page.goto('finance');
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible();
  await expect(page.getByText('Ana Sintética')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cobrar' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/5565999990000\?text=.*pix%40example\.test/
  );
  await assertA11y(page);

  await page.getByRole('button', { name: 'Registrar pagamento' }).click();
  await page.getByRole('button', { name: 'Confirmar pagamento' }).click();
  await expect(page.getByText('Nenhum valor a receber.')).toBeVisible();

  await page.getByRole('button', { name: 'Receita Saúde pendente (1)' }).click();
  await page.getByRole('button', { name: 'Registrar Receita Saúde' }).click();
  const receipt = page.getByRole('dialog', { name: 'Registrar Receita Saúde' });
  await expect(receipt.getByText('529.982.247-25').first()).toBeVisible();
  await assertA11y(page);
  await receipt.getByLabel('Número (opcional)').fill('42');
  await receipt.getByRole('button', { name: 'Marcar como emitido' }).click();

  await page.getByRole('button', { name: 'Recebidos (1)' }).click();
  await expect(page.getByText('Receita Saúde nº 42')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desfazer pagamento' })).toHaveCount(0);
});

test('finalizing the record from the dashboard completes the appointment and bills it', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await registerSyntheticUser(page);
  await configureFee(page);
  await createPatient(page, { name: 'Ana Sintética', birthDate: '1990-05-10' });
  await schedule(page, { patient: 'Ana Sintética', date: await localDate(page), time: '23:59' });

  await page.goto('dashboard');
  await page.getByRole('link', { name: 'Abrir registro' }).click();
  await expect(page.getByLabel('Data')).toHaveValue(await localDate(page));
  await page.getByRole('button', { name: 'Iniciar registro' }).click();
  await page.getByLabel('Tema principal').fill('Tema sintético');
  await page.getByRole('button', { name: 'Finalizar' }).click();

  await expect(page.getByText('Registro finalizado.', { exact: true })).toBeVisible();
  await expect(page.getByText('Cobrança de R$ 150,00 criada.')).toBeVisible();

  await page.getByRole('button', { name: 'Reabrir' }).click();
  await expect(page.getByText('Registro reaberto.')).toBeVisible();
  await page.getByLabel('Evolução').fill('Evolução sintética');
  await page.getByRole('button', { name: 'Salvar versão' }).click();
  await expect(page.getByText('Registro salvo e versionado.')).toBeVisible();
  await expect(page.getByText('Versão 3', { exact: true })).toBeVisible();

  await page.goto('agenda');
  await expect(page.getByRole('link', { name: 'Abrir registro' })).toBeVisible();
  await page.goto('finance');
  await expect(page.getByRole('button', { name: 'A receber (1)' })).toBeVisible();
});

test('minor requires a guardian, who receives the reminder and accepts the consent', async ({ page }) => {
  await registerSyntheticUser(page);

  await page.goto('patients/new');
  await page.getByLabel('Nome completo').fill('Bia Sintética');
  await page.getByLabel('Data de nascimento').fill(await localDate(page, -3650));
  await page.getByRole('button', { name: 'Cadastrar paciente' }).click();
  await expect(page.getByText('Informe o responsável legal.')).toBeVisible();

  await createPatient(page, {
    name: 'Bia Sintética',
    birthDate: await localDate(page, -3650),
    guardian: 'Carla Sintética'
  });

  await page.getByRole('button', { name: 'Termos' }).click();
  await page.getByRole('button', { name: 'Novo termo' }).click();
  await page.getByRole('button', { name: 'Criar termo' }).click();
  await expect(page.getByText(/Preencha antes de salvar/)).toBeVisible();
  await page.getByLabel('Texto do termo').fill('Termo sintético para teste.');
  await page.getByRole('button', { name: 'Criar termo' }).click();

  await page.getByRole('button', { name: 'Registrar aceite' }).click();
  const consent = page.getByRole('dialog');
  await expect(consent.getByText('Termo sintético para teste.')).toBeVisible();
  await assertA11y(page);
  await consent.getByLabel('Nome completo do responsável legal').fill('Carla Sintética');
  await consent.getByRole('checkbox').check();
  await consent.getByRole('button', { name: 'Registrar aceite' }).click();
  await expect(page.getByText(/Aceito por Carla Sintética \(responsável legal\)/)).toBeVisible();

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await download).suggestedFilename()).toBe('termo-service-contract.pdf');

  await schedule(page, { patient: 'Bia Sintética', date: await localDate(page, 1) });
  await page.getByRole('button', { name: 'Lembretes de amanhã' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Lembretes de amanhã' }).getByRole('link', { name: 'Lembrar' })
  ).toHaveAttribute('href', /^https:\/\/wa\.me\/5565988880000\?text=Ol%C3%A1%2C%20Carla/);
});

test('patient form and finance fit small screens', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await registerSyntheticUser(page);
  await createPatient(page, { name: 'Ana Sintética', birthDate: '1990-05-10' });
  await assertNoPageHorizontalOverflow(page);

  await page.getByRole('button', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Nova cobrança' }).click();
  await page.getByLabel('Valor (R$)').fill('99,90');
  await page.getByRole('button', { name: 'Criar cobrança' }).click();
  await expect(page.getByText('R$ 99,90')).toBeVisible();
  await assertNoPageHorizontalOverflow(page);

  await page.goto('finance');
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible();
  await assertNoPageHorizontalOverflow(page);

  await page.goto('patients/new');
  await assertNoPageHorizontalOverflow(page);
  await assertA11y(page);
});

test('appointment is rescheduled and a declaration is issued', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept());
  await registerSyntheticUser(page);
  await page.goto('settings');
  await page.locator('input[name="crp"]').fill('14/01234');
  await page.locator('select[name="crpUf"]').selectOption('MT');
  await page.getByRole('button', { name: 'Salvar Alterações' }).click();
  await expect(page.getByText('Perfil atualizado com sucesso!')).toBeVisible();

  await createPatient(page, { name: 'Ana Sintética', birthDate: '1990-05-10' });
  const today = await localDate(page);
  await schedule(page, { patient: 'Ana Sintética', date: today });
  await page.getByRole('button', { name: 'Remarcar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remarcar atendimento' });
  await dialog.getByLabel('Nova data').fill(today);
  await dialog.getByLabel('Novo horário').fill('15:00');
  await dialog.getByRole('button', { name: 'Criar novo agendamento' }).click();
  await expect(page.getByText('Novo agendamento criado; o anterior foi preservado.')).toBeVisible();
  await expect(page.getByText('15:00')).toBeVisible();

  await page.goto('documents/generate');
  await page.getByRole('button', { name: /^Declaração/ }).click();
  await page.getByLabel('Pessoa atendida').selectOption({ label: 'Ana Sintética' });
  await page.getByLabel(/^Destinatário/).fill('Instituição sintética');
  await page.getByLabel(/^Finalidade/).fill('Comprovar comparecimento');
  await page.getByLabel(/^Data do atendimento/).fill(today);
  await page.getByLabel(/^Horário inicial/).fill('09:00');
  await page.getByLabel(/^Horário final/).fill('09:50');
  await page.getByLabel(/^Local/).fill('Cuiabá');
  await expect(page.getByLabel(/^Data de emissão/)).toHaveValue(today);
  await page.getByRole('button', { name: 'Prévia do PDF' }).click();
  await expect(page.getByRole('heading', { name: 'PDF que será emitido' })).toBeVisible();
  await page.getByRole('button', { name: 'Emitir versão' }).click();
  await expect(page.getByText('Documento emitido e armazenado como versão imutável.')).toBeVisible();
  await expect(page).toHaveURL(/\/documents$/);

  await page.goto('reports');
  await page.getByLabel('Paciente', { exact: true }).selectOption({ label: 'Ana Sintética' });
  const summary = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await summary).suggestedFilename()).toMatch(/^Resumo_Ana-Sintetica_.*\.pdf$/);
  await assertA11y(page);

  await page.getByLabel('Tipo de relatório').selectOption('statistics');
  const statistics = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar PDF' }).click();
  expect((await statistics).suggestedFilename()).toMatch(/^Relatorio-estatistico_/);
});
