
import express from 'express'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { WebSocketServer, WebSocket } from 'ws'

import {
    criarSala,
    buscarSala,
    adicionarJogador,
    removerJogador,
    marcarJogadorConectado,
    marcarJogadorDesconectado,
    removerSalaVazia
} from './salas.js'

import {
    criarJogo,
    buscarJogo,
    iniciarJogo,
    responderPergunta,
    atualizarConexaoJogador,
    removerJogo
} from './jogo.js'

// Configurações

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const app = express()
const servidor = http.createServer(app)

app.disable('x-powered-by')

const PORT = Number(process.env.PORT) || 3000
const HOST = '0.0.0.0'

const TEMPO_RECONEXAO = 60 * 1000

app.use(express.static(path.resolve(__dirname, '../public')))

app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok' })
})

// socket -> dados da conexão
const conexoes = new Map()

// token -> dados da sessão
const sessoes = new Map()

// token -> temporizador de remoção
const temporizadores = new Map()

const wss = new WebSocketServer({
    server: servidor,
    path: '/ws'
})

// Enviar mensagem

function enviar(socket, tipo, payload = {}) {
    if (socket.readyState !== WebSocket.OPEN) {
        return
    }

    socket.send(JSON.stringify({
        type: tipo,
        payload
    }))
}

// Dados públicos de um jogador

function dadosJogador(jogador) {
    return {
        id: jogador.id,
        nome: jogador.nome,
        conectado: jogador.conectado
    }
}

// Enviar mensagem para todos os jogadores de uma sala

function enviarParaSala(codigo, tipo, payload = {}) {
    for (const [socket, dados] of conexoes) {
        if (dados.codigoSala === codigo) {
            enviar(socket, tipo, payload)
        }
    }
}

// Dados públicos da partida

function dadosJogo(jogo, idJogador) {
    const jogadorAtual = jogo.status === 'em andamento'
        ? jogo.jogadores[jogo.turnoAtual]
        : null

    // A pergunta só é revelada ao jogador da vez

    const suaVez = Boolean(
        jogadorAtual && jogadorAtual.id === idJogador
    )

    return {
        codigoSala: jogo.codigoSala,
        status: jogo.status,
        suaVez,
        rodadaAtual: jogo.rodadaAtual,
        totalRodadas: jogo.totalRodadas,
        perguntaAtual: suaVez && jogo.perguntaAtual
            ? {
                enunciado: jogo.perguntaAtual.enunciado,
                fraseBase: jogo.perguntaAtual.fraseBase,
                opcoes: jogo.perguntaAtual.opcoes
            }
            : null,
        jogadorAtual: jogadorAtual
            ? {
                id: jogadorAtual.id,
                nome: jogadorAtual.nome
            }
            : null,
        jogadores: jogo.jogadores.map(jogador => ({
            id: jogador.id,
            nome: jogador.nome,
            ...(jogo.status === 'finalizado' ? { pontos: jogador.pontos } : {}),
            conectado: jogador.conectado
        })),
        ultimaResposta: jogo.historico.length > 0
            ? {
                rodada: jogo.historico[jogo.historico.length - 1].rodada,
                jogador: jogo.historico[jogo.historico.length - 1].jogador,
                resposta: jogo.historico[jogo.historico.length - 1].resposta,
                pontos: jogo.historico[jogo.historico.length - 1].pontos
            }
            : null
    }
}

// Enviar o estado da partida a cada jogador (com a pergunta só para quem é a vez)

function enviarJogoParaSala(codigo, tipo, jogo) {
    for (const [socket, dados] of conexoes) {
        if (dados.codigoSala === codigo) {
            enviar(socket, tipo, dadosJogo(jogo, dados.idJogador))
        }
    }
}

// Sincroniza a conexão do jogador com a partida (pula a vez de quem caiu)

function atualizarConexaoNoJogo(codigo, idJogador, conectado) {
    const jogo = atualizarConexaoJogador(codigo, idJogador, conectado)

    if (!jogo) {
        return
    }

    enviarJogoParaSala(
        codigo,
        jogo.status === 'finalizado' ? 'game-finished' : 'question-updated',
        jogo
    )
}

// Atualizar participantes da sala

function atualizarSala(codigo) {
    const sala = buscarSala(codigo)

    if (!sala) {
        return
    }

    const dadosSala = {
        codigo: sala.codigo,
        jogadores: sala.jogadores.map(dadosJogador)
    }

    enviarParaSala(codigo, 'room-updated', dadosSala)
}

// Limpar temporizador de uma sessão

function limparTemporizador(token) {
    const temporizador = temporizadores.get(token)

    if (temporizador) {
        clearTimeout(temporizador)
        temporizadores.delete(token)
    }
}

// Criar uma sessão para um jogador

function criarSessao(sala, jogador, socket, token) {
    const sessao = {
        codigoSala: sala.codigo,
        idJogador: jogador.id,
        socket
    }

    sessoes.set(token, sessao)

    conexoes.set(socket, {
        codigoSala: sala.codigo,
        idJogador: jogador.id,
        sessionToken: token
    })

    return sessao
}

// Remover definitivamente uma sessão

function encerrarSessao(token) {
    const sessao = sessoes.get(token)

    if (!sessao) {
        return
    }

    limparTemporizador(token)

    if (sessao.socket) {
        conexoes.delete(sessao.socket)
    }

    sessoes.delete(token)

    removerJogador(
        sessao.codigoSala,
        sessao.idJogador
    )

    const sala = buscarSala(sessao.codigoSala)

    if (!sala) {
        removerJogo(sessao.codigoSala)
    }

    atualizarSala(sessao.codigoSala)
}

// Jogador perdeu a conexão

function desconectarJogador(socket) {
    const conexao = conexoes.get(socket)

    if (!conexao) {
        return
    }

    conexoes.delete(socket)

    const sessao = sessoes.get(conexao.sessionToken)

    // Impede que uma conexão antiga desconecte uma sessão recuperada

    if (!sessao || sessao.socket !== socket) {
        return
    }

    sessao.socket = null

    marcarJogadorDesconectado(
        sessao.codigoSala,
        sessao.idJogador
    )

    atualizarSala(sessao.codigoSala)

    atualizarConexaoNoJogo(
        sessao.codigoSala,
        sessao.idJogador,
        false
    )

    limparTemporizador(conexao.sessionToken)

    const token = conexao.sessionToken

    const temporizador = setTimeout(() => {
        const sessaoAtual = sessoes.get(token)

        if (!sessaoAtual || sessaoAtual.socket !== null) {
            return
        }

        console.log('Tempo de reconexão expirado.')

        encerrarSessao(token)
    }, TEMPO_RECONEXAO)

    temporizadores.set(token, temporizador)
}

// Criar sala

function criarNovaSala(socket, payload) {
    if (conexoes.has(socket)) {
        enviar(socket, 'error', {
            message: 'Você já está em uma sala. Saia dela antes de criar outra.'
        })

        return
    }

    if (
        typeof payload.playerName !== 'string' ||
        !payload.playerName.trim() ||
        payload.playerName.trim().length > 20
    ) {
        enviar(socket, 'error', {
            message: 'Informe um nome de até 20 caracteres.'
        })

        return
    }

    const sala = criarSala()
    const token = randomUUID()

    const jogador = adicionarJogador(
        sala.codigo,
        payload.playerName,
        token
    )

    if (!jogador) {
        removerSalaVazia(sala.codigo)

        enviar(socket, 'error', {
            message: 'Não foi possível criar a sala.'
        })

        return
    }

    criarSessao(sala, jogador, socket, token)

    enviar(socket, 'room-created', {
        codigo: sala.codigo,
        jogador: dadosJogador(jogador),
        sessionToken: token
    })

    atualizarSala(sala.codigo)
}

// Entrar em sala

function entrarNaSala(socket, payload) {
    if (conexoes.has(socket)) {
        enviar(socket, 'error', {
            message: 'Você já está em uma sala. Saia dela antes de entrar em outra.'
        })

        return
    }

    if (
        typeof payload.roomCode !== 'string' ||
        typeof payload.playerName !== 'string' ||
        !payload.playerName.trim() ||
        payload.playerName.trim().length > 20
    ) {
        enviar(socket, 'error', {
            message: 'Nome ou código da sala inválido.'
        })

        return
    }

    const sala = buscarSala(payload.roomCode)

    if (!sala) {
        enviar(socket, 'error', {
            message: 'Essa sala não existe ou já foi encerrada.'
        })

        return
    }

    const jogoExistente = buscarJogo(sala.codigo)

    if (jogoExistente && jogoExistente.status !== 'aguardando') {
        enviar(socket, 'error', {
            message: 'A partida já começou. Não é possível entrar agora.'
        })

        return
    }

    const token = randomUUID()

    const jogador = adicionarJogador(
        sala.codigo,
        payload.playerName,
        token
    )

    if (!jogador) {
        enviar(socket, 'error', {
            message: 'Não foi possível entrar na sala.'
        })

        return
    }

    criarSessao(sala, jogador, socket, token)

    enviar(socket, 'room-joined', {
        codigo: sala.codigo,
        jogador: dadosJogador(jogador),
        sessionToken: token
    })

    atualizarSala(sala.codigo)
}

// Recuperar sessão

function recuperarSessao(socket, payload) {
    const token = payload.sessionToken

    if (typeof token !== 'string' || !token) {
        enviar(socket, 'session-invalid', {
            message: 'Sessão inválida.'
        })

        return
    }

    if (conexoes.has(socket)) {
        enviar(socket, 'error', {
            message: 'Esta conexão já está em uma sala.'
        })

        return
    }

    const sessao = sessoes.get(token)

    if (!sessao) {
        enviar(socket, 'session-invalid', {
            message: 'Sua sessão expirou. Entre novamente.'
        })

        return
    }

    const sala = buscarSala(sessao.codigoSala)

    const jogador = sala?.jogadores.find(
        jogador => jogador.id === sessao.idJogador
    )

    if (!sala || !jogador) {
        encerrarSessao(token)

        enviar(socket, 'session-invalid', {
            message: 'Não foi possível recuperar sua sala.'
        })

        return
    }

    limparTemporizador(token)

    const conexaoAntiga = sessao.socket

    // Atualiza a sessão antes de fechar a conexão antiga

    sessao.socket = socket

    if (conexaoAntiga && conexaoAntiga !== socket) {
        conexoes.delete(conexaoAntiga)

        conexaoAntiga.close(
            4001,
            'Sessão recuperada em outra conexão'
        )
    }

    conexoes.set(socket, {
        codigoSala: sessao.codigoSala,
        idJogador: sessao.idJogador,
        sessionToken: token
    })

    marcarJogadorConectado(
        sessao.codigoSala,
        sessao.idJogador
    )

    enviar(socket, 'session-resumed', {
        codigo: sala.codigo,
        jogador: dadosJogador(jogador),
        sessionToken: token
    })

    atualizarSala(sala.codigo)

    atualizarConexaoNoJogo(sala.codigo, jogador.id, true)

    // Se já existe uma partida, envia seu estado ao jogador que voltou

    const jogo = buscarJogo(sala.codigo)

    if (jogo) {
        enviar(socket, 'game-state', dadosJogo(jogo, sessao.idJogador))
    }

    console.log(`Sessão recuperada: ${jogador.nome}`)
}

// Sair voluntariamente

function sairDaSala(socket) {
    const conexao = conexoes.get(socket)

    if (!conexao) {
        return
    }

    encerrarSessao(conexao.sessionToken)
}

// Iniciar partida

function iniciarPartida(socket) {
    const conexao = conexoes.get(socket)

    if (!conexao) {
        enviar(socket, 'error', {
            message: 'Você precisa estar em uma sala.'
        })

        return
    }

    const sala = buscarSala(conexao.codigoSala)

    if (!sala) {
        enviar(socket, 'error', {
            message: 'Sala não encontrada.'
        })

        return
    }

    // O primeiro jogador da sala é o organizador

    if (sala.jogadores[0]?.id !== conexao.idJogador) {
        enviar(socket, 'error', {
            message: 'Somente o organizador pode iniciar a partida.'
        })

        return
    }

    if (buscarJogo(sala.codigo)) {
        enviar(socket, 'error', {
            message: 'Já existe uma partida nesta sala.'
        })

        return
    }

    const jogadoresConectados = sala.jogadores.filter(
        jogador => jogador.conectado
    )

    if (jogadoresConectados.length < 2) {
        enviar(socket, 'error', {
            message: 'São necessários pelo menos dois jogadores conectados.'
        })

        return
    }

    const jogo = criarJogo(
        sala.codigo,
        jogadoresConectados
    )

    if (!jogo) {
        enviar(socket, 'error', {
            message: 'Não foi possível criar a partida.'
        })

        return
    }

    const partida = iniciarJogo(sala.codigo)

    if (!partida) {
        removerJogo(sala.codigo)

        enviar(socket, 'error', {
            message: 'Não foi possível iniciar a partida.'
        })

        return
    }

    enviarJogoParaSala(
        sala.codigo,
        'game-started',
        partida
    )

    console.log(`Partida iniciada na sala ${sala.codigo}`)
}

// Responder pergunta

function responder(socket, payload) {
    const conexao = conexoes.get(socket)

    if (!conexao) {
        enviar(socket, 'error', {
            message: 'Você precisa estar em uma sala.'
        })

        return
    }

    if (typeof payload.resposta !== 'string') {
        enviar(socket, 'error', {
            message: 'Resposta inválida.'
        })

        return
    }

    const jogo = buscarJogo(conexao.codigoSala)

    if (!jogo) {
        enviar(socket, 'error', {
            message: 'Não existe uma partida nesta sala.'
        })

        return
    }

    const resultado = responderPergunta(
        conexao.codigoSala,
        conexao.idJogador,
        payload.resposta
    )

    if (!resultado) {
        enviar(socket, 'error', {
            message: 'Não é seu turno ou a resposta é inválida.'
        })

        return
    }

    enviar(socket, 'answer-accepted', {
        message: 'Resposta registrada com sucesso.'
    })

    if (resultado.status === 'finalizado') {
        enviarJogoParaSala(
            conexao.codigoSala,
            'game-finished',
            resultado
        )

        console.log(`Partida finalizada na sala ${conexao.codigoSala}`)

        return
    }

    enviarJogoParaSala(
        conexao.codigoSala,
        'question-updated',
        resultado
    )
}

// Novas conexões

wss.on('connection', socket => {
    console.log('Novo jogador conectado!')

    enviar(socket, 'connection', {
        message: 'Conectado ao servidor!'
    })

    socket.on('message', mensagem => {
        try {
            const dados = JSON.parse(mensagem.toString())

            if (
                !dados ||
                typeof dados !== 'object' ||
                Array.isArray(dados)
            ) {
                enviar(socket, 'error', {
                    message: 'Formato de mensagem inválido.'
                })

                return
            }

            const payload = dados.payload ?? {}

            if (
                typeof payload !== 'object' ||
                Array.isArray(payload)
            ) {
                enviar(socket, 'error', {
                    message: 'Dados da mensagem inválidos.'
                })

                return
            }

            switch (dados.type) {
                case 'create-room':
                    criarNovaSala(socket, payload)
                    break

                case 'join-room':
                    entrarNaSala(socket, payload)
                    break

                case 'resume-session':
                    recuperarSessao(socket, payload)
                    break

                case 'leave-room': {
                    const conexao = conexoes.get(socket)
                    const jogo = conexao
                        ? buscarJogo(conexao.codigoSala)
                        : null

                    if (!conexao) {
                        enviar(socket, 'error', {
                            message: 'Você não está em nenhuma sala.'
                        })

                        break
                    }

                    if (jogo?.status === 'em andamento') {
                        enviar(socket, 'error', {
                            message: 'Não é possível sair durante uma partida.'
                        })

                        break
                    }

                    sairDaSala(socket)

                    enviar(socket, 'room-left', {
                        message: 'Você saiu da sala.'
                    })

                    break
                }

                case 'start-game':
                    iniciarPartida(socket)
                    break

                case 'answer-question':
                    responder(socket, payload)
                    break

                case 'ping':
                    enviar(socket, 'pong')
                    break

                default:
                    enviar(socket, 'error', {
                        message: 'Tipo de mensagem desconhecido.'
                    })
            }

        } catch (erro) {
            console.error('Erro ao processar mensagem:', erro)

            enviar(socket, 'error', {
                message: 'Não foi possível interpretar a mensagem.'
            })
        }
    })

    socket.on('close', () => {
        console.log('Jogador desconectado!')

        desconectarJogador(socket)
    })

    socket.on('error', erro => {
        console.error('Erro WebSocket:', erro.message)
    })
})

// Inicialização

servidor.listen(PORT, HOST, () => {
    console.log(`Servidor iniciado na porta ${PORT}`)
})
