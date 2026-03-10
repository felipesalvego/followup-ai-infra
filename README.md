# 🚀 FollowUp AI - Infraestrutura

## O qu
[truncated]
do n8n: [codes
[truncated]
aces.dev/github.com/seu-user/followup-ai-infra](https://codespaces.dev/github.com/seu-user/followup-ai-infra)

---

## 📋 Após iniciar

1. **Aguarde 3 minutos** (Docker subindo)
2. **Acesse:**
   - n8n: Porta 5678 (forwarded)
   - API: Porta 3000
   - Evolution API: Porta 8080

3. **Configure o WhatsApp:**
   - Abra `http://localhost:8080` na aba do Codespaces
   - Escaneie o QR code com seu celular

4. **Importe o workflow:**
   - Acesse n8n → Workflows → Import
   - Arquivo: `n8n-workflows/whatsapp-automation.json`

---

## 🔐 Credenciais padrão

| Serviço | URL | Login | Senha |
|---------|-----|-------|-------|
| n8n | `:5678` | - | n8n-api-token-changesecret |
| API | `:3000` | - | - |
| Evolution | `:8080` | admin | admin123 |

---

## 📝 Variáveis de ambiente

Crie um arquivo `.env` na raiz:

```env
# OpenAI (para IA gerar respostas)
OPENAI_API_KEY=sua-chave-aqui

# Opcional: Kimi/Zo AI
ZO_API_KEY=sua-chave-zo

# Webhook secret
WEBHOOK_SECRET=seu-webhook-secret
```

---

## 🎯 O que acontece

1. Cliente conecta WhatsApp via QR code
2. Evolution API recebe mensagens
3. n8n workflow processa com IA
4. API armazena leads automaticamente
5. IA responde perguntas comuns
6. Marca follow-ups no calendário

---

## 💰 Modelo de negócio sugerido

- **Free:** 50 mensagens/mês
- **Pro:** R$ 79/mês (1.000 mensagens)
- **Business:** R$ 199/mês (ilimitado + IA avançada)

---

## 🆘 Suporte

Abra uma issue neste repositório.

---

**Pronto para usar?** 🚀
