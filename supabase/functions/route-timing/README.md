# Horários automáticos do Rotas Italik

O webhook de entregas que envia eventos ao Grok não muda. Este é o caminho inverso:
o Grok envia horários ao app somente depois de montar uma rota ou de receber um
pedido de recálculo. O app não dispara cálculo por parada nem importa texto.

## Conectar o bot

1. No app (admin), Configurações → Horários do bot, gere a chave uma vez.
2. No Grok Bot, Connect apps → Add a custom connector → Remote HTTPS, informe
   a URL mostrada no app. No campo seguro de cabeçalhos do conector, cadastre
   Authorization com valor Bearer seguido da chave. Não cole a chave no chat.
3. Configure o bot a chamar as duas ferramentas após montar ou recalcular:
   consultar_rota_para_horarios e enviar_horarios_da_rota. A primeira fornece
   IDs e ordem. Se a data corresponder a várias rotas, use o route_id correto
   ou esclareça a rota em vez de adivinhar.
4. Ao montar, passe planned_at e predicted_at iguais, sem os 15 minutos extras.
   Ao recalcular, passe apenas predicted_at das paradas pendentes e da volta.
   O primeiro horário fica como referência; horários reais das paradas
   concluídas são mantidos.

O mesmo endereço atende webhooks HTTP autenticados diretamente:
GET ?route_id=... ou GET ?data=2026-12-21 para consulta;
POST envia o JSON abaixo. Os horários são ISO 8601 com data e fuso.
Uma resposta 200 com zero atualizações também pode indicar reenvio ou
evento antigo, sem alteração.

{
  "route_id": "route-1",
  "calculated_at": "2026-12-21T08:20:00-03:00",
  "retorno": {
    "planned_at": "2026-12-21T11:16:00-03:00",
    "predicted_at": "2026-12-21T11:16:00-03:00"
  },
  "paradas": [
    {
      "stop_id": "stop-1",
      "planned_at": "2026-12-21T08:42:00-03:00",
      "predicted_at": "2026-12-21T08:42:00-03:00"
    }
  ]
}

A função route-timing deve ser implantada com verificação JWT do gateway
desativada somente para essa função, pois ela exige e valida seu próprio
Bearer em todo pedido. O banco guarda somente o SHA-256 da chave aleatória
gerada no painel. Gerar outra chave invalida a anterior.

Teste: Node 24, @electric-sql/pglite 0.3.15, variável ROTA_TEST_MODULES
apontando para a pasta node_modules que contém PGlite. Na raiz, execute
node tests/automatic-route-timing.test.mts.
