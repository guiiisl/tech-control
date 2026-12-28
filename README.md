# TECH CONTROL

**Veja como está o seu PC, entenda o que há de errado e resolva, sem enviar seus dados para lugar nenhum.**

Aplicativo pessoal para Windows 10 e 11 (64 bits). Versão 0.2.1, criada por **Guilherme | GZN**.

![Visão geral com uso de processador, vídeo, memória e disco](docs/imagens/visao-geral.png)

**Ir para:** [Começar](#começar) · [O que ele faz](#o-que-ele-faz) · [Segurança](#antes-de-mudar-ele-pergunta) · [Atalhos](#atalhos) · [Dúvidas](#dúvidas-rápidas) · [Desenvolver](#para-desenvolver) · [Autoria](#autoria)

## Começar

Baixe na página de [Releases](../../releases/latest):

| Você quer | Abra |
|---|---|
| Instalar no computador | **TECH-CONTROL-Instalador** |
| Usar sem instalar | **TECH-CONTROL-Portatil** |

O arquivo não tem assinatura digital, então o Windows pode mostrar um aviso na primeira abertura.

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
<summary><b>O que ainda não foi testado?</b></summary>

- Funções com a autorização real de administrador, incluindo SFC, DISM e redefinições de rede.
- Troca do plano de energia e efeito imediato dos ajustes de mouse.
- Desinstalação de um programa real.
- O instalador e o uso no Windows 10.
</details>

## Para desenvolver

Você precisa do Node.js 22.12 ou mais novo. Na primeira vez, rode `npm install`.

| Comando | O que faz |
|---|---|
| `npm start` | Abre o aplicativo |
| `npm test` | Roda os testes |
| `npm run dist` | Gera os executáveis em `dist` |

Use um caminho curto para o projeto: o gerador do instalador falha em caminhos muito longos.

```text
TECH CONTROL
├─ dist/            executáveis gerados (fora do repositório)
├─ docs/imagens/    imagens deste README
├─ build/           ícone
├─ src/
│  ├─ main/         processo principal, banco e segurança
│  │  └─ modules/   um arquivo por área (rede, discos, drivers...)
│  ├─ preload/      lista do que a interface pode chamar
│  └─ renderer/     interface
│     └─ pages/     uma página por item do menu
└─ test/            testes
```

<details>
<summary><b>Testar a interface</b></summary>

```text
node test/e2e.js <grupo> <porta> <pasta-de-saida>
```

Grupos: `paginas`, `funcoes`, `alteracoes`, `testes`, `confirmacoes` e `temas`. A pasta de saída recebe as capturas de tela. O grupo `alteracoes` deixa um pequeno arquivo de teste na Lixeira.
</details>

## Autoria

Criado por **Guilherme | GZN**.

GitHub: [@guiiisl](https://github.com/guiiisl)
