# Entrada em produção

**Um merge no `main` publica o site.** Conclua os passos 1 a 5 antes, nesta ordem.

## 1. Decidir sobre os dados atuais

- Se forem só testes, comece com um projeto Firebase novo. É o caminho mais simples e dispensa todas as migrações.
- Se houver dado real, faça um backup e siga os guias `docs/MIGRATION_*.md` antes de publicar.

## 2. Preparar o Firebase

1. Ative o plano Blaze (exigido pelo Cloud Storage) e configure um alerta de orçamento.
2. Ative Authentication (e-mail/senha e Google), Firestore e Storage. Prefira a região `southamerica-east1`.
3. Autorize o domínio do site em Authentication > Settings > Authorized domains.

## 3. Publicar regras e índices

```bash
npx firebase-tools login
npx firebase-tools deploy --only firestore:rules,firestore:indexes,storage --project <id-do-projeto>
```

O deploy de Storage pede permissão para as regras consultarem o Firestore. Aceite; sem ela os arquivos ficam inacessíveis. Espere os índices ficarem com status "Enabled".

## 4. Configurar o administrador

O e-mail fixo no código foi removido. Entre uma vez no app com a sua conta e depois rode:

```bash
npm install --no-save firebase-admin
gcloud auth application-default login
GOOGLE_CLOUD_PROJECT=<id-do-projeto> node scripts/admin-account.mjs grant-admin <seu-email>
```

O mesmo script bloqueia e desbloqueia contas (`block` e `unblock`).

## 5. Conferir os segredos do GitHub

Em Settings > Secrets and variables > Actions, mantenha as seis variáveis `VITE_FIREBASE_*` apontando para o projeto certo. As `VITE_SUPABASE_*` não são mais usadas.

## 6. Publicar

- **GitHub Pages:** faça o merge no `main`.
- **Firebase Hosting (recomendado para uso real):** aplica os cabeçalhos de segurança de `firebase.json`, o que o GitHub Pages não permite.

  ```bash
  npm run build:hosting
  npx firebase-tools deploy --only hosting --project <id-do-projeto>
  ```

  O build local lê as variáveis do arquivo `.env`.

## 7. Encerrar o Supabase antigo

Arquivos enviados pela versão antiga usavam link público. Antes de reativar o projeto `psinote` no Supabase, planeje tornar o bucket `documents` privado; depois migre ou apague os arquivos.

## Antes de atender pacientes reais

- [ ] Backup automático do Firestore ativo e uma restauração testada.
- [ ] Modelos de contrato, consentimento e documentos revisados por profissional e advogado.
- [ ] Política de guarda e descarte de prontuário definida.
- [ ] Política de privacidade e canal de atendimento ao titular publicados.
- [ ] Verificação em duas etapas na conta do administrador.
