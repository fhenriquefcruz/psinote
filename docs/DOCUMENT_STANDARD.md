# Padrão dos documentos em PDF

Todo PDF passa por `src/pdf/pdfEngine.js`. As telas nunca desenham PDF: elas montam um `PrintableDocument` em `src/domain/printableDocuments.js`.

## Estrutura

1. **Timbre** centralizado: nome, área e CRP do profissional, com um fio curto. O nome PsiNote não aparece no documento.
2. **Título** centralizado e, nos documentos internos, o aviso de sigilo.
3. **Quadro de identificação** em duas colunas, com o rótulo sobre o valor. Valores longos ocupam a largura toda.
4. **Texto** justificado. Listas têm recuo próprio e, nos termos, o nome de cada cláusula ganha destaque.
5. **Fecho:** local e data à direita, assinatura ao centro. Com duas partes, as assinaturas ficam lado a lado.
6. **Rodapé:** contato do profissional e, em documentos com mais de uma página, a numeração. Documentos para assinar reservam rubrica da primeira à penúltima página, conforme a Resolução CFP 06/2019.

## Medidas

| Elemento | Fonte | Corpo |
|---|---|---|
| Nome no timbre | Newsreader Medium | 17 pt |
| Título | Newsreader Medium | 21 pt |
| Seção | Newsreader Medium | 13,5 pt |
| Texto | Newsreader Regular | 11,8 pt |
| Rótulos e rodapé | Inter | 7,6 pt |

A4, margens laterais de 28 mm. O verde `#176b62` aparece só no fio do timbre e nos títulos de seção.

## Regras de composição

- As quebras de linha são escolhidas para o parágrafo inteiro, para manter os espaços parecidos e evitar palavra solta no fim.
- `R$`, `CPF`, `CRP` e `nº` não se separam do número.
- Documento curto distribui a sobra da página entre topo, texto e assinatura.
- Se um ajuste pequeno de entrelinha poupa uma folha quase vazia, o documento usa a versão compacta. O corpo da letra não muda.
- Título de seção nunca fica no fim da página, e parágrafo não deixa linha isolada.
- A assinatura leva consigo as três últimas linhas do texto.
- Tabelas repetem o cabeçalho na página seguinte.

## Símbolos

As fontes embutidas cobrem o português e o alfabeto latino estendido. Um emoji ou símbolo sem fonte interrompe a geração com aviso, para que nada suma do documento em silêncio.

## Novo tipo de documento

Crie uma função que devolva um `PrintableDocument` e inclua-a em `tests/unit/printableDocuments.test.mjs`.
