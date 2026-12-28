# Entrada em produção

Roteiro para um **projeto Firebase novo**, com banco vazio. Os dados da versão antiga eram de teste, então nenhuma migração é necessária.

O site novo vai primeiro para o Firebase Hosting, em um endereço próprio. O site atual no GitHub Pages continua como está até o passo 8.

Rode os comandos na pasta do projeto, na branch `feat/gestao-consultorio`. Troque `ID` pelo identificador do projeto, por exemplo `psinote-app`.

## 1. Criar o projeto

```bash
npm ci
npx firebase-tools login
npx firebase-tools projects:create ID --display-name PsiNote
```

O identificador é único no mundo e não muda depois.

## 2. Ativar o plano Blaze

No [console do Firebase](https://console.firebase.google.com), abra o projeto e faça o upgrade para o Blaze. Crie um alerta de orçamento na mesma tela.

O Cloud Storage exige esse plano.

## 3. Criar banco, login e arquivos

```bash
npx firebase-tools firestore:databases:create "(default)" --location southamerica-east1 --delete-protection ENABLED --point-in-time-recovery ENABLED --project ID
npx firebase-tools firestore:backups:schedules:create --recurrence DAILY --retention 14d --project ID
```

O backup diário e a recuperação por ponto no tempo são cobrados conforme o uso.

No console:

1. **Authentication:** ative E-mail/senha e Google.
2. **Storage:** clique em começar e escolha a região `southamerica-east1`.

**A região não pode ser trocada depois.** São Paulo mantém os dados clínicos no Brasil, mas a cota gratuita de arquivos só vale em `us-central1`, `us-east1` e `us-west1`. Em São Paulo, o armazenamento é cobrado pelo uso.

## 4. Publicar regras e índices

```bash
npx firebase-tools deploy --only firestore,storage --project ID
```

Aceite quando pedir permissão para as regras de Storage consultarem o Firestore. Sem ela, os arquivos ficam inacessíveis. Espere os índices ficarem com status "Enabled" no console.

## 5. Conectar o app

```bash
npx firebase-tools apps:create WEB PsiNote --project ID
npx firebase-tools apps:sdkconfig WEB --project ID
```

Copie `.env.example` para `.env` e preencha com os valores exibidos. O arquivo `.env` não vai para o Git.

## 6. Publicar no Firebase Hosting

```bash
npm run build:hosting
npx firebase-tools deploy --only hosting --project ID
```

O endereço é `https://ID.web.app`.

## 7. Virar administrador e conferir

Crie sua conta no site novo. Depois:

```bash
npm install --no-save firebase-admin
gcloud auth application-default login
node scripts/admin-account.mjs ID grant-admin seu-email@exemplo.com
```

Sem o `gcloud` instalado, use o [Cloud Shell](https://shell.cloud.google.com): clone o repositório lá e rode só o primeiro e o último comando.

Saia, entre de novo e confira, com um paciente fictício:

- [ ] Login com e-mail e com Google.
- [ ] Agendar, finalizar o registro, receber e registrar o recibo.
- [ ] Emitir uma declaração, ver a prévia e abrir o PDF em Documentos.
- [ ] Anexar um arquivo e abri-lo.
- [ ] Criar um termo e registrar o aceite.

## 8. Trocar o site antigo

O merge no `main` publica no GitHub Pages. Antes, atualize os segredos do GitHub com os valores do projeto novo:

```bash
gh secret set --env-file .env --repo fhenriquefcruz/psinote
```

Autorize também `fhenriquefcruz.github.io` em Authentication > Settings > Authorized domains.

Para uso com pacientes reais, prefira o endereço do Firebase Hosting: ele aplica os cabeçalhos de segurança de `firebase.json`, o que o GitHub Pages não permite.

## 9. Desligar o que é antigo

Depois de conferir o site novo, apague o projeto Firebase antigo e o projeto `psinote` do Supabase. Os arquivos do Supabase usavam link público; não o reative sem necessidade.

## Antes de atender pacientes reais

- [ ] Uma restauração de backup testada.
- [ ] Modelos de contrato, consentimento e documentos revisados por profissional e advogado.
- [ ] Política de guarda e descarte de prontuário definida.
- [ ] Política de privacidade e canal de atendimento ao titular publicados.
- [ ] Verificação em duas etapas na conta do administrador.
