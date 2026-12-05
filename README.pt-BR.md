# n8n-nodes-datta-crm (português)

*English: [README.md](README.md)*

Nodes da comunidade n8n para o **[Datta CRM](https://dattacrm.com.br/conheca)**, CRM multitenant para empresas e agências de marketing que junta leads, vendas, captação e o resultado dos anúncios da Meta, do Google e do LinkedIn num lugar só.

Os nodes usam a API REST pública do Datta CRM (`/api/v1`, [especificação OpenAPI](https://dattacrm.com.br/api/v1/openapi.json)).

## O que dá para fazer

- **Leads**: criar ou atualizar (casando por telefone e depois e-mail), buscar, pôr tags, mover entre listas e etapas do funil e enviar o rastreamento do clique (fbclid, gclid, ttclid, ctwa_clid, UTMs).
- **Vendas**: criar ou atualizar vendas de qualquer plataforma de pagamento, sem duplicar (gateway + ID da transação), com documento do comprador, parcelas e tags de venda.
- **Formulários**: criar, editar, ativar e desativar.
- **Rascunhos de e-mail**: criar e editar campanhas em rascunho. O node nunca envia e-mail; alguém revisa e agenda no CRM.
- **Métricas de anúncios e relatórios**: enviar gasto e resultados diários de Meta, Google, TikTok ou LinkedIn e ler o resumo semanal de desempenho.
- **Gatilhos em tempo real**: iniciar um workflow em eventos do CRM como `lead.created`, `form.submitted`, `sale.paid` ou `tag.added`, por webhooks assinados com HMAC que o próprio trigger cria e remove.

## Instalação

No n8n: **Settings → Community Nodes → Install** e digite `n8n-nodes-datta-crm`.

## Credencial

1. No Datta CRM, abra **Integrações → API** e crie uma chave de API.
2. No n8n, crie uma credencial **Datta CRM API** com a chave. A URL base padrão é `https://dattacrm.com.br`.

Guia completo: <https://ajuda.dattacrm.com.br/integracoes/api/n8n/>

A referência detalhada de cada operação está no [README em inglês](README.md#reference).

## Licença

[MIT](LICENSE)
