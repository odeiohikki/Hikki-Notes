# R62 — implantação e homologação
1. GitHub: Settings > Secrets and variables > Actions > New repository secret. Nome FIREBASE_ANDROID_CONFIG, valor: conteúdo de google-services.json (não a chave da conta de serviço).
2. Cloudflare: atualizar worker.js com cloudflare/sports-worker.js. Preservar FIREBASE_SERVICE_ACCOUNT e SPORTS_STATE.
3. Configurar Cron Trigger * * * * * somente após publicar o código. A primeira execução valida FCM sem enviar mensagem.
4. Consultar /health: firebase true confirma autorização de envio, não entrega no aparelho. null significa ainda não validado.
5. Compilar APK pelo workflow Android APK, verificar resultado e instalar sobre a versão existente, sem desinstalar. Exportar backup verificável antes.
6. Ativar notificações ao vivo nas configurações Meu Time. Verificar permissão Android.
7. Testar entrega real com mensagem de teste autorizada ou partida real. Conferir app aberto, minimizado, fechado normalmente; force stop não é suportado.
8. Conferir backup, PIN e lembretes locais.
## Limitações
ESPN não oficial, disponibilidade variável. KV tem consistência eventual; entrega exatamente uma vez não é garantida. Cron e FCM podem atrasar. Escudos remotos ainda exigem mapeamento verificado. Não guardar credenciais no GitHub público.
