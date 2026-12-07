
import Socket from './socket.js'

const socket = new Socket()

// Elementos da interface
const nomeCriador = document.querySelector('#nome-criador')
const nomeJogador = document.querySelector('#nome-jogador')
const codigoSala = document.querySelector('#codigo-sala')

const botaoCriar = document.querySelector('#criar-sala')
const botaoEntrar = document.querySelector('#entrar-sala')
const botaoSair = document.querySelector('#sair-sala')

const codigoAtual = document.querySelector('#codigo-atual')
const listaJogadores = document.querySelector('#lista-jogadores')
const mensagem = document.querySelector('#mensagem')

// Elementos do jogo
const botaoIniciar = document.querySelector('#iniciar-jogo')
const areaJogo = document.querySelector('#area-jogo')
const perguntaAtual = document.querySelector('#pergunta-atual')
const jogadorAtual = document.querySelector('#jogador-atual')
const rodadaAtual = document.querySelector('#rodada-atual')
const alternativas = document.querySelector('#alternativas')
const fraseBase = document.querySelector('#frase-base')
const rankingFinal = document.querySelector('#ranking-final')

// Telas
const telaInicio = document.querySelector('#tela-inicio')
const telaSala = document.querySelector('#tela-sala')
const telaJogo = document.querySelector('#area-jogo')
const avisoEspera = document.querySelector('#aviso-espera')
const cartaoPergunta = document.querySelector('#cartao-pergunta')
const ultimaResposta = document.querySelector('#ultima-resposta')
const fimDeJogo = document.querySelector('#fim-de-jogo')
const vencedor = document.querySelector('#vencedor')
const botaoVoltar = document.querySelector('#voltar-inicio')

let meuId = null

function mostrarTela(tela) {
    telaInicio.hidden = tela !== 'inicio'
    telaSala.hidden = tela !== 'sala'
    telaJogo.hidden = tela !== 'jogo'

    if (tela !== 'jogo') {
        fimDeJogo.hidden = true
    }
}

// Voltar ao início depois do fim da partida
botaoVoltar.addEventListener('click', () => {
    socket.enviar('leave-room')
})

// Criar sala
function criarSala() {
    const nome = nomeCriador.value.trim()

    if (!nome) {
        mensagem.textContent = 'Digite seu nome.'
        return
    }

    socket.enviar('create-room', {
        playerName: nome
    })
}

botaoCriar.addEventListener('click', criarSala)

nomeCriador.addEventListener('keydown', evento => {
    if (evento.key === 'Enter') {
        evento.preventDefault()
        criarSala()
    }
})

// Entrar em sala
botaoEntrar.addEventListener('click', () => {
    const nome = nomeJogador.value.trim()
    const codigo = codigoSala.value.trim().toUpperCase()

    if (!nome || !codigo) {
        mensagem.textContent = 'Preencha seu nome e o código da sala.'
        return
    }

    socket.enviar('join-room', {
        playerName: nome,
        roomCode: codigo
    })
})

// Sair da sala
botaoSair.addEventListener('click', () => {
    socket.enviar('leave-room')
})

// Iniciar partida
botaoIniciar.addEventListener('click', () => {
    socket.enviar('start-game')
})

// Atualizar informações do jogo
function atualizarJogo(dados) {
    mostrarTela('jogo')

    const finalizada = dados.status === 'finalizado'

    rodadaAtual.textContent = finalizada
        ? 'Partida encerrada'
        : `Rodada ${dados.rodadaAtual} de ${dados.totalRodadas}`

    // A pergunta só chega para o jogador da vez
    cartaoPergunta.classList.toggle('minha', Boolean(dados.suaVez))
    cartaoPergunta.classList.toggle('espera', !dados.suaVez)

    alternativas.replaceChildren()
    fraseBase.textContent = ''

    if (finalizada) {
        perguntaAtual.textContent = 'Partida finalizada!'
    } else if (dados.suaVez && dados.perguntaAtual) {
        perguntaAtual.textContent = dados.perguntaAtual.enunciado
        fraseBase.textContent = dados.perguntaAtual.fraseBase

        dados.perguntaAtual.opcoes.forEach(opcao => {
            const botao = document.createElement('button')
            botao.type = 'button'
            botao.className = 'botao botao-alternativa'
            botao.textContent = opcao
            botao.addEventListener('click', () => {
                socket.enviar('answer-question', {
                    resposta: opcao
                })
            })
            alternativas.appendChild(botao)
        })
    } else {
        perguntaAtual.textContent = dados.jogadorAtual
            ? `Aguarde... ${dados.jogadorAtual.nome} está respondendo.`
            : ''
    }

    jogadorAtual.classList.toggle('minha', Boolean(dados.suaVez))

    jogadorAtual.textContent = dados.suaVez
        ? 'É a sua vez!'
        : dados.jogadorAtual
            ? `Vez de: ${dados.jogadorAtual.nome}`
            : ''

    if (dados.ultimaResposta) {
        const { jogador, resposta } = dados.ultimaResposta
        ultimaResposta.textContent = `${jogador} respondeu: ${resposta}`
    } else {
        ultimaResposta.textContent = ''
    }

    if (finalizada) {
        const ranking = [...dados.jogadores]
            .sort((a, b) => b.pontos - a.pontos || a.nome.localeCompare(b.nome))

        const maior = ranking[0].pontos
        const vencedores = ranking
            .filter(item => item.pontos === maior)
            .map(item => item.nome)

        vencedor.textContent = vencedores.length > 1
            ? `Empate: ${vencedores.join(' e ')} (${maior} pts)`
            : `${vencedores[0]} venceu com ${maior} pts!`

        rankingFinal.replaceChildren()
        ranking.forEach((jogador, indice) => {
            const item = document.createElement('li')
            const posicao = document.createElement('span')
            const pontos = document.createElement('strong')

            posicao.textContent = `${indice + 1}º ${jogador.nome}`
            pontos.textContent = `${jogador.pontos} pts`
            item.append(posicao, pontos)
            rankingFinal.appendChild(item)
        })

        fimDeJogo.hidden = false
    }
}

// Conexão estabelecida
socket.ouvir('connection', dados => {
    mensagem.textContent = dados.message

    const token = localStorage.getItem('sessionToken')

    if (token) {
        mensagem.textContent = 'Tentando recuperar sua sala...'

        socket.enviar('resume-session', {
            sessionToken: token
        })
    }
})

// Sala criada
socket.ouvir('room-created', dados => {
    localStorage.setItem('sessionToken', dados.sessionToken)

    meuId = dados.jogador.id
    mostrarTela('sala')

    codigoAtual.textContent = dados.codigo
    mensagem.textContent = 'Sala criada com sucesso!'
})

// Entrada confirmada
socket.ouvir('room-joined', dados => {
    localStorage.setItem('sessionToken', dados.sessionToken)

    meuId = dados.jogador.id
    mostrarTela('sala')

    codigoAtual.textContent = dados.codigo
    mensagem.textContent = 'Você entrou na sala!'
})

// Sessão recuperada
socket.ouvir('session-resumed', dados => {
    localStorage.setItem('sessionToken', dados.sessionToken)

    meuId = dados.jogador.id
    mostrarTela('sala')

    codigoAtual.textContent = dados.codigo
    mensagem.textContent = 'Você voltou para sua sala!'
})

// Sessão inválida ou expirada
socket.ouvir('session-invalid', dados => {
    localStorage.removeItem('sessionToken')

    codigoAtual.textContent = '---'
    listaJogadores.replaceChildren()
    meuId = null
    mostrarTela('inicio')

    mensagem.textContent = dados.message
})

// Atualização dos jogadores
socket.ouvir('room-updated', dados => {
    listaJogadores.replaceChildren()

    dados.jogadores.forEach(jogador => {
        const item = document.createElement('li')

        item.textContent = jogador.conectado
            ? jogador.nome
            : `${jogador.nome} (desconectado)`

        if (!jogador.conectado) {
            item.classList.add('fora')
        }

        listaJogadores.appendChild(item)
    })

    // Só o organizador (primeiro da sala) inicia a partida
    const organizador = dados.jogadores[0]?.id === meuId
    const conectados = dados.jogadores.filter(item => item.conectado).length

    botaoIniciar.hidden = !organizador
    botaoIniciar.disabled = conectados < 2
    avisoEspera.hidden = organizador
})

// Saída da sala
socket.ouvir('room-left', dados => {
    localStorage.removeItem('sessionToken')

    codigoAtual.textContent = '---'
    listaJogadores.replaceChildren()
    meuId = null
    mostrarTela('inicio')

    mensagem.textContent = dados.message
})

// Partida iniciada
socket.ouvir('game-started', dados => {
    mensagem.textContent = 'A partida começou!'
    atualizarJogo(dados)
})

// Nova pergunta ou atualização da partida
socket.ouvir('question-updated', dados => {
    mensagem.textContent = dados.suaVez ? 'É a sua vez!' : 'Aguarde sua vez.'
    atualizarJogo(dados)
})

// Resposta aceita
socket.ouvir('answer-accepted', () => {
    mensagem.textContent = 'Resposta registrada!'
})

// Partida finalizada
socket.ouvir('game-finished', dados => {
    atualizarJogo(dados)
    mensagem.textContent = 'Fim de jogo! Confira a pontuação.'
})

// Recuperação do estado da partida
socket.ouvir('game-state', dados => {
    atualizarJogo(dados)
})

// Erros do servidor
socket.ouvir('error', dados => {
    mensagem.textContent = dados.message
})

// Conectar ao servidor
socket.conectar()
