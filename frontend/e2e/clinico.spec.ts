import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { login, showSources } from './helpers'

async function axe(page: Page) {
  // Página rolada: o link que já passou por baixo do cabeçalho preso contaria como pequeno demais para o dedo.
  const loose = await page.addStyleTag({ content: 'header { position: static !important }' })
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  await loose.evaluate((style) => (style as Element).remove())
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

const group = (within: Page | Locator, name: string) => within.getByRole('group', { name, exact: true })

/** Abre a caixa de fonte deste pedaço do formulário e cita um item da lista de termos. */
async function cite(within: Locator, page: number) {
  const box = within.locator('details').filter({ hasText: 'Fonte e página (0)' }).first()
  await box.locator('summary').click()
  await box.getByRole('button', { name: 'Fonte', exact: true }).click()
  // Depois de citar, o rótulo muda para (1): a caixa é achada pelo campo aberto.
  const open = within.locator('details[open]').last()
  await open.getByLabel('Fonte', { exact: false }).first().selectOption('z-anatomy-ta2')
  await open.getByLabel('Página', { exact: true }).fill(String(page))
  await open.locator('summary').click()
}

async function option(decision: Locator, name: string, rating: string) {
  const box = group(decision, name)
  await box.getByLabel('Texto da opção').fill(`${name} de demonstração`)
  await box.getByLabel('Avaliação').selectOption(rating)
  await box.getByLabel('Por quê (com a fonte)').fill(`explicação de demonstração da ${name}`)
  await box.getByLabel('O que acontece na simulação (opcional)').fill(`consequência da ${name}`)
  await cite(box, 5)
}

async function publishQuestion(owner: Page, statement: string) {
  await owner.goto('/admin/questoes')
  await owner.getByLabel('Tipo da questão nova').selectOption('VERDADEIRO_FALSO')
  await owner.getByRole('button', { name: 'Escrever questão' }).click()
  await owner.getByRole('textbox', { name: 'Afirmação' }).fill(statement)
  await owner.getByRole('radio', { name: 'Verdadeira' }).check()
  await owner.getByRole('button', { name: 'Fonte', exact: true }).click()
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: /No ar: versão 1/ })).toBeVisible()
}

/** Marca cada página citada, registra a revisão e publica. */
async function reviewAndPublish(owner: Page, pages: number) {
  const review = owner.getByRole('region', { name: 'Revisão', exact: true })
  await expect(review.getByRole('button', { name: 'Registrar revisão' })).toBeDisabled()
  await expect(review.getByRole('checkbox', { name: /^Conferi:/ })).toHaveCount(pages)
  // A página citada abre ali mesmo, junto do que ela sustenta.
  await review.getByRole('button', { name: 'Ver página' }).first().click()
  await expect(review.getByRole('region', { name: 'Página da fonte' })).toBeVisible()
  await review.getByRole('button', { name: 'Fechar página' }).click()
  for (const box of await review.getByRole('checkbox').all()) await box.check()
  await axe(owner)
  await review.getByRole('button', { name: 'Registrar revisão' }).click()
  await expect(review.getByText(/Revisão registrada por .+ em .+/)).toBeVisible()
  await review.getByRole('button', { name: 'Publicar versão 1' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar' })).toBeVisible()
  await expect(owner.getByRole('heading', { name: 'Revisões registradas' })).toBeVisible()
}

test('o dono escreve, revisa e publica o caso; o aluno decide etapa por etapa e revê o caminho', async ({
  browser,
  page: student,
}, info) => {
  test.setTimeout(60_000)
  const title = `DEMO caso ${info.project.name} ${Date.now()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  const linked = `DEMO afirmação ligada ao ${title}`
  await publishQuestion(owner, linked)
  await owner.goto('/admin/casos')
  await axe(owner)
  await owner.getByLabel('Título do caso novo').fill(title)
  await owner.getByRole('button', { name: 'Criar caso' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(owner.getByRole('note', { name: 'Aviso educacional' })).toContainText('Material de estudo.')

  await owner.getByLabel('Fictícia, inventada para estudo').check()
  await owner.getByRole('button', { name: 'Etapa', exact: true }).click()
  const first = group(owner, 'Etapa 1')
  await first.getByRole('button', { name: 'Informação', exact: true }).click()
  await first.getByLabel('Informação 1', { exact: true }).fill('pessoa inventada de demonstração')
  await first.getByRole('button', { name: 'Decisão', exact: true }).click()
  await first.getByLabel('Pergunta').fill('O que perguntar na demonstração?')
  await option(first, 'Opção A', 'ADEQUADA')
  await option(first, 'Opção B', 'INADEQUADA')
  await first.getByRole('searchbox').fill('diafragma')
  await first
    .getByRole('button', { name: /Diafragma/ })
    .first()
    .click()

  await owner.getByRole('button', { name: 'Etapa', exact: true }).click()
  const second = group(owner, 'Etapa 2')
  await second.getByRole('button', { name: 'Informação', exact: true }).click()
  await second.getByLabel('Informação 1', { exact: true }).fill('achado citado de demonstração')
  await second.getByLabel(/Dado inventado/).uncheck()
  await owner.getByRole('button', { name: 'Salvar rascunho' }).click()
  // O servidor diz o que falta: a afirmação da etapa 2 está sem fonte.
  await expect(owner.getByText(/achado citado de demonstração" precisa de fonte e página/)).toBeVisible()
  await expect(owner.getByText('Complete o rascunho.')).toBeVisible()
  await cite(second, 6)
  await owner.getByLabel(/^Questões do banco/).selectOption({ label: linked })
  await owner.getByRole('button', { name: 'Salvar rascunho' }).click()
  await reviewAndPublish(owner, 2)

  await login(student, 'aluno@exemplo.test')
  await student.goto('/casos')
  await axe(student)
  await student.getByRole('link', { name: title }).click()
  await expect(student.getByRole('note', { name: 'Aviso educacional' })).toContainText('simulação')
  // Quem conferiu foi o dono: o selo não pode falar em IA.
  await expect(student.getByText(/^Conferido com as fontes em .+, versão 1\.$/)).toBeVisible()
  await expect(student).toHaveTitle(`${title} · fisionation`)
  await axe(student)

  await student.getByRole('button', { name: 'Começar o caso' }).click()
  await expect(student.getByText('Etapa 1 de 2')).toBeVisible()
  await expect(student.getByRole('note', { name: 'Aviso educacional' })).toBeVisible()
  await expect(student.getByText('(dado fictício)')).toBeVisible()
  await expect(student.getByText('explicação de demonstração')).toHaveCount(0)
  await expect(student.getByText('achado citado de demonstração')).toHaveCount(0)
  await axe(student)
  await student.getByRole('radio', { name: /Opção B de demonstração/ }).check()
  await student.getByRole('button', { name: 'Confirmar decisão' }).click()

  const comment = student.getByRole('region', { name: 'O que perguntar na demonstração?' })
  await expect(comment.getByRole('heading')).toBeFocused()
  const mine = comment.getByRole('listitem').filter({ hasText: '(sua escolha)' })
  await expect(mine).toContainText('Inadequada')
  await expect(mine).toContainText('Na simulação: consequência da Opção B')
  await showSources(student)
  await expect(mine.getByRole('link', { name: /item 5/ })).toBeVisible()
  await expect(student.getByText('achado citado de demonstração')).toBeVisible()

  // Sai e volta: continua de onde parou.
  await student.goto('/casos')
  await student
    .getByRole('listitem')
    .filter({ has: student.getByRole('heading', { name: title }) })
    .getByRole('link', { name: 'Continuar de onde parou' })
    .click()
  await expect(student.getByText('Etapa 2 de 2')).toBeVisible()
  await student.getByRole('button', { name: 'Continuar', exact: true }).click()
  await expect(student.getByRole('heading', { name: 'O que você decidiu' })).toBeVisible()
  await expect(student.getByText('Suas escolhas: 1 inadequada.')).toBeVisible()
  await axe(student)
  await student.getByRole('button', { name: 'Praticar a questão ligada' }).click()
  await expect(student.getByRole('heading', { name: linked })).toBeVisible()
  await expect(student.getByText('Questão 1 de 1')).toBeVisible()
})

test('protocolo publicado mostra a dose com página, o que falta e a evidência limitada', async ({
  browser,
  page: student,
}, info) => {
  test.setTimeout(60_000)
  const title = `DEMO protocolo ${info.project.name} ${Date.now()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/protocolos')
  // Rascunho nunca publicado some ao descartar, e a pessoa volta para a lista.
  await owner.getByLabel('Título do protocolo novo').fill(`${title} descartado`)
  await owner.getByRole('button', { name: 'Criar protocolo' }).click()
  await owner.getByRole('button', { name: 'Descartar rascunho' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText('Protocolos de exercícios')
  await expect(owner.getByRole('link', { name: `${title} descartado` })).toHaveCount(0)
  await owner.getByLabel('Título do protocolo novo').fill(title)
  await owner.getByRole('button', { name: 'Criar protocolo' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(title)

  const origin = group(owner, 'De onde vem')
  await origin.getByLabel('Diretriz ou fonte principal').selectOption('z-anatomy-ta2')
  await origin.getByLabel('Condição e contexto que a fonte descreve').fill('condição de demonstração')
  await cite(origin, 3)
  const evidence = group(origin, 'Força da evidência do protocolo')
  await evidence.getByLabel('O que a fonte diz da evidência').selectOption('LACUNA')
  await evidence.getByLabel('O que a fonte ressalva (opcional)').fill('faltam estudos na demonstração')
  await cite(evidence, 4)
  await owner.getByLabel('Conferi: a fonte não traz contraindicações').check()

  await owner.getByRole('button', { name: 'Fase', exact: true }).click()
  const phase = group(owner, 'Fase 1')
  await phase.getByLabel('Nome da fase').fill('fase de demonstração')
  await phase.getByRole('button', { name: 'Exercício', exact: true }).click()
  const exercise = group(phase, 'Exercício 1')
  await exercise.getByLabel('Nome do exercício').fill('exercício de demonstração')
  await exercise.getByRole('button', { name: 'Parâmetro', exact: true }).click()
  await exercise.getByLabel(/^Parâmetro 1/).selectOption('SERIES')
  await exercise.getByLabel('O que a fonte diz: séries').fill('3 séries de demonstração')
  await cite(exercise, 5)
  await exercise.getByLabel('O que a fonte diz da evidência').selectOption('NAO_INFORMADA')
  await owner.getByRole('button', { name: 'Salvar rascunho' }).click()
  await reviewAndPublish(owner, 3)

  await login(student, 'aluno@exemplo.test')
  await student.goto('/protocolos')
  const card = student.getByRole('listitem').filter({ has: student.getByRole('heading', { name: title }) })
  await expect(card).toContainText('Evidência limitada')
  await axe(student)
  await card.getByRole('link', { name: title }).click()
  await expect(student.getByRole('note', { name: 'Aviso educacional' })).toContainText('Não é prescrição')
  await expect(student).toHaveTitle(`${title} · fisionation`)
  await expect(student.getByText('Falta evidência, segundo a fonte')).toBeVisible()
  await expect(student.getByText('faltam estudos na demonstração')).toBeVisible()
  await expect(student.getByText('Isso não quer dizer que elas não existam.')).toBeVisible()
  const shown = student.getByRole('region', { name: 'exercício de demonstração' })
  await expect(shown).toContainText('3 séries de demonstração')
  // O texto vem limpo. As fontes aparecem quando a pessoa pede, e a escolha fica guardada.
  await expect(shown.getByRole('link', { name: /item 5/ })).toHaveCount(0)
  await showSources(student)
  await expect(shown.getByRole('link', { name: /item 5/ })).toBeVisible()
  await student.reload()
  await expect(shown.getByRole('link', { name: /item 5/ })).toBeVisible()
  await expect(shown).toContainText('Sem registro aqui: repetições ou duração, carga, progressão.')
  await student.getByRole('button', { name: 'Fase estudada' }).click()
  await expect(student.getByRole('button', { name: 'Fase estudada' })).toHaveAttribute('aria-pressed', 'true')
  await axe(student)
})

test('casos e protocolos pedem conta, e quem estuda não entra na edição', async ({ page }) => {
  for (const path of ['/casos', '/protocolos', '/casos/nao-existe', '/protocolos/nao-existe']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: 'Entre para estudar' })).toBeVisible()
  }
  await login(page, 'aluno@exemplo.test')
  for (const path of ['/admin/casos', '/admin/protocolos', '/admin/casos/x', '/admin/protocolos/x']) {
    await page.goto(path)
    await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()
  }
  await page.goto('/casos/nao-existe')
  await expect(page.getByRole('heading', { name: 'Este caso não está no ar' })).toBeVisible()
  await page.goto('/protocolos/nao-existe')
  await expect(page.getByRole('heading', { name: 'Este protocolo não está no ar' })).toBeVisible()
})
