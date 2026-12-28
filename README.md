# PsiNote

Sistema de gestão para psicólogos autônomos. O fluxo central é **atendeu → registrou → recebeu → emitiu recibo**.

## O que faz

- **Visão do dia:** próximo atendimento, registros pendentes e pendências financeiras.
- **Agenda:** dia, semana, mês e lista, com recorrência e lembrete pronto no WhatsApp.
- **Sessões:** registro com salvamento automático, finalização e histórico de versões.
- **Financeiro:** cobrança criada ao concluir o atendimento, pagamentos, atrasos, controle de Receita Saúde ou NFS-e e exportação em CSV.
- **Pacientes:** cadastro com responsável legal, valor da sessão, contrato e consentimento com aceite registrado.
- **Documentos:** declaração e relatório versionados, com armazenamento privado. Todos os PDFs seguem o mesmo [padrão visual](docs/DOCUMENT_STANDARD.md), com o timbre do profissional.

O PsiNote controla recibos, mas não emite documento fiscal. Os textos de contrato e consentimento são modelos-base e precisam de revisão profissional e jurídica.

## Tecnologias

React, Vite, Firebase (Auth, Firestore e Storage). Publicação em GitHub Pages ou Firebase Hosting.

## Rodar localmente

```bash
cp .env.example .env   # preencha as variáveis VITE_FIREBASE_*
npm ci
npm run dev
```

## Validar

```bash
npm run validate            # auditoria, lint, tipos, testes e build
npm run test:e2e:emulated   # jornadas no navegador, com emuladores
```

## Publicar

Siga [docs/GO_LIVE.md](docs/GO_LIVE.md) na ordem. Um merge no `main` publica o site automaticamente.

## Mais documentação

[Arquitetura](ARCHITECTURE.md) · [Modelo de dados](DATA_MODEL.md) · [Segurança](SECURITY.md) · [Privacidade](PRIVACY.md) · [Testes](TESTING.md)
