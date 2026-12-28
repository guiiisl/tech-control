# TECH CONTROL

**Aplicativo gratuito e de código aberto que mostra como está o seu PC com Windows, explica o que há de errado e ajuda a resolver.**

Funciona no seu computador, sem conta e sem enviar seus dados. Para Windows 10 e 11 de 64 bits.

### ⬇️ [Baixar o instalador](https://github.com/guiiisl/tech-control/releases/latest/download/TECH-CONTROL-Instalador.exe) ou a [versão portátil](https://github.com/guiiisl/tech-control/releases/latest/download/TECH-CONTROL-Portatil.exe)

![Visão geral com uso de processador, vídeo, memória e disco](docs/imagens/visao-geral.png)

**Ir para:** [Começar](#começar) · [O que ele faz](#o-que-ele-faz) · [O que dá para desfazer](#antes-de-mudar-ele-pergunta) · [Atalhos](#atalhos) · [Dúvidas](#dúvidas-rápidas) · [Código](#código-aberto)

## Começar

1. **Baixe** um dos arquivos acima. O instalador coloca o programa no menu Iniciar; o portátil abre direto, sem instalar.
2. **Abra o arquivo.** Se o Windows mostrar "O Windows protegeu o computador", é porque o programa não tem assinatura digital paga. Clique em **Mais informações → Executar assim mesmo** se você baixou por esta página.
3. **Olhe a Visão geral.** Ela lista o que merece atenção, com a explicação e o que fazer.

Quer conferir o arquivo antes? Compare o SHA-256 dele com o `SHA256SUMS.txt` da [Release](https://github.com/guiiisl/tech-control/releases/latest).

> [!IMPORTANT]
> O projeto é novo. Ainda não foram testados em uso real: o instalador, o Windows 10, as funções que pedem administrador (como SFC, DISM e redefinições de rede) e a desinstalação de programas. Faça backup antes de usar essas funções.

## O que ele faz

| Se você pensa... | Vá em |
|---|---|
| "O PC está lento agora" | **Monitoramento**: uso ao vivo, histórico e processos |
| "Que peças eu tenho?" | **Hardware** e **Drivers**, com links oficiais dos fabricantes |
| "Tem algo errado?" | **Diagnóstico**: falhas explicadas e relatório para guardar |
| "O disco está cheio" | **Armazenamento** e **Otimização**: arquivos grandes e temporários |
| "O Windows demora para iniciar" | **Otimização**: programas de inicialização |
| "Quero ajustar o mouse para jogar" | **Otimização para jogos**: o que funciona e o que é mito |
| "A internet caiu" | **Rede**: teste de conexão, ping e perda de pacotes |
| "Quero remover um programa por completo" | **Desinstalador**: desinstala e mostra o que sobrou |
| "Preciso reparar o Windows" | **Avançado**: SFC, DISM, rede, serviços e tarefas |

<details>
<summary><b>Ver mais telas</b></summary>

**Tema noturno**
![Visão geral no tema noturno](docs/imagens/tema-noturno.png)

**13 temas, tamanho de fonte e densidade**
![Tela de personalização](docs/imagens/personalizacao.png)

**Avançado, com risco e consequência de cada operação**
![Tela Avançado](docs/imagens/avancado.png)

</details>

## Antes de mudar, ele pergunta

![Confirmação com valor atual, novo valor, risco e como desfazer](docs/imagens/confirmacao.png)

Nada vem pré-selecionado e cada alteração pede a sua confirmação.

| Ação | Dá para desfazer? |
|---|---|
| Mouse, inicialização, energia, tarefas e serviços | ✅ Sim, com o botão **Reverter** |
| Entradas de Registro removidas pelo desinstalador | ✅ Sim, com o botão **Reverter** |
| Temporários do seu usuário e pastas de resíduos | ♻️ Vão para a Lixeira |
| Temporários do Windows e downloads do Windows Update | ❌ Não, a exclusão é definitiva |
| Desinstalação de um programa | ❌ Não, é preciso instalar de novo |
| SFC, DISM, Winsock, TCP/IP e cache de DNS | ❌ Não há reversão automática |

O botão **Reverter** fica em **Avançado → Alterações e backups**.

## Atalhos

| Tecla | Ação | Tecla | Ação |
|---|---|---|---|
| `Ctrl+1` | Visão geral | `Ctrl+7` | Armazenamento |
| `Ctrl+2` | Monitoramento | `Ctrl+8` | Drivers |
| `Ctrl+3` | Hardware | `Ctrl+9` | Personalização |
| `Ctrl+4` | Diagnóstico | `Ctrl+,` | Configurações |
| `Ctrl+5` | Otimização | `Ctrl+Shift+A` | Avançado |
| `Ctrl+6` | Rede | `F1` | Ajuda |
| `Ctrl+K` | Busca rápida | `Ctrl+R` | Atualizar |

`Esc` fecha a janela aberta ou cancela a operação. Para trocar as teclas, abra **Configurações → Atalhos**.

## Dúvidas rápidas

<details>
<summary><b>Por que a temperatura do processador não aparece?</b></summary>

O Windows não oferece esse sensor na maioria dos computadores. O aplicativo só mostra o que consegue ler de verdade.
</details>

<details>
<summary><b>Por que o Windows pede administrador?</b></summary>

Algumas leituras e alterações exigem essa permissão. O pedido só aparece quando você inicia uma delas.
</details>

<details>
<summary><b>Onde ficam meus dados?</b></summary>

Em `%APPDATA%\TECH CONTROL`: preferências e histórico em `tech-control.db`, e cópias de segurança em `backups`. Desinstalar o TECH CONTROL não apaga essa pasta.
</details>

<details>
<summary><b>Encontrei um problema. E agora?</b></summary>

Abra uma [issue](https://github.com/guiiisl/tech-control/issues) dizendo o que você fez, o que esperava e o que aconteceu. Para falhas de segurança, use o [aviso privado](SECURITY.md).
</details>

## Código aberto

Você pode usar, estudar, modificar e distribuir o projeto pela [licença MIT](LICENSE). Para rodar a partir do código, instale o [Node.js](https://nodejs.org) 22.12 ou mais novo e o [Git](https://git-scm.com), e use uma pasta de caminho curto:

```text
git clone https://github.com/guiiisl/tech-control.git
cd tech-control
npm install
npm start
```

| Comando | O que faz |
|---|---|
| `npm test` | Roda os testes. Eles usam chaves e pastas descartáveis |
| `npm run dist` | Gera o instalador e o portátil em `dist` |

```text
src/main/          processo principal, banco e segurança
src/main/modules/  um arquivo por área (rede, discos, drivers...)
src/preload/       lista do que a interface pode chamar
src/renderer/      interface, com uma página por item do menu
test/              testes
```

<details>
<summary><b>Testar a interface</b></summary>

```text
node test/e2e.js <grupo> <porta> <pasta-de-saida>
```

Grupos: `paginas`, `funcoes`, `alteracoes`, `testes`, `confirmacoes` e `temas`. A pasta de saída recebe as capturas de tela. O grupo `alteracoes` deixa um pequeno arquivo de teste na Lixeira.
</details>

Os testes rodam a cada envio. Os executáveis de cada Release são gerados pelo GitHub a partir deste código.

## Autoria

Criado por **Guilherme | GZN** · [@guiiisl](https://github.com/guiiisl)
