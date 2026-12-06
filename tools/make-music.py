# tools/make-music.py
#
# 离线生成 7 首「清亮欢快高八度钢琴 / 古筝和弦 + 轻盈八音盒领奏」配乐（均属 100% 公有领域）：
#   中国经典民乐（3 首）：
#     1) src/golden-snake.mp3        —— 《金蛇狂舞》（聂耳 1934，132 BPM 欢庆古筝和弦）
#     2) src/clouds-chasing-moon.mp3 —— 《彩云追月》（任光 1935，124 BPM 轻快五声和弦）
#     3) src/jasmine-flower.mp3      —— 《茉莉花》（江南传统民歌，112 BPM 清甜古筝和弦）
#   全球岁末经典（4 首，全部提亮八度 + 提速轻快化，告别沉闷低音）：
#     4) src/jingle-bells.mp3        —— 《铃儿响叮当》（122 BPM 明快和弦）
#     5) src/merry-christmas.mp3     —— 《We Wish You a Merry Christmas》（128 BPM 轻快华尔兹）
#     6) src/happy-new-year.mp3      —— 《新年好》（120 BPM 喜庆明快版）
#     7) src/canon-in-d.mp3          —— 《卡农》（92 BPM 清澈明亮八音盒钢琴）
#
# 音色亮点：
#   - 和弦音区全部抬升至清亮中高频（自动抬高低于 C3 的浑浊低音，消除手机扬声器闷糊感）；
#   - 去除沉闷低通滤波，改为 135Hz 高通去淤 + 明亮钢片琴/古筝高次泛音，清透欢快有年味；
#   - 采用 24kHz / 32kbps 单声道 MP3 编码，7 首总计仅约 760 KB，整包仍远低于 2MB 上限。

import os
import subprocess
import wave

import numpy as np

SAMPLE_RATE = 24000
BITRATE = '32k'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TMP_DIR = os.path.join(ROOT, 'build-tmp')
SRC_DIR = os.path.join(ROOT, 'src')

NOTE_OFFSETS = {
    'C': -9, 'C#': -8, 'DB': -8,
    'D': -7, 'D#': -6, 'EB': -6,
    'E': -5,
    'F': -4, 'F#': -3, 'GB': -3,
    'G': -2, 'G#': -1, 'AB': -1,
    'A': 0,  'A#': 1,  'BB': 1,
    'B': 2,
}

# 清亮明朗的亮音钢琴（Bright Acoustic Piano）：起音干脆、泛音通透
BRIGHT_PIANO_PARTIALS = (
    (1.00, 1.00, 1.00),
    (2.00, 0.56, 0.78),
    (3.00, 0.30, 0.62),
    (4.00, 0.16, 0.48),
    (5.00, 0.085, 0.36),
    (6.00, 0.042, 0.25),
)

# 古筝/扬琴清脆拨弦泛音（用于 3 首中国民乐和弦织体）
GUZHENG_PARTIALS = (
    (1.00, 1.00, 1.00),
    (2.00, 0.68, 0.74),
    (3.00, 0.40, 0.56),
    (4.00, 0.22, 0.42),
    (5.00, 0.12, 0.30),
    (6.00, 0.06, 0.22),
)

# 清脆明亮的八音盒/钢片琴领奏
BRIGHT_BELL_PARTIALS = (
    (1.00, 1.00, 1.00),
    (2.00, 0.42, 0.68),
    (3.00, 0.18, 0.46),
    (4.00, 0.08, 0.32),
)


# ==============================================================================
# 中国民乐 1：金蛇狂舞（聂耳，1934，C 五声宫调，132 BPM，欢快喜庆）
# ==============================================================================

GS_CHORDS_A = (
    (('A3', 'E4', 'G4', 'C5'), 2, 0.014),
    (('G3', 'D4', 'G4', 'C5'), 2, 0.014),
    (('A3', 'E4', 'G4', 'B4'), 2, 0.014),
    (('E3', 'B3', 'D4', 'G4'), 2, 0.014),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.014),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.014),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.014),
    (('G3', 'D4', 'G4', 'C5'), 2, 0.014),
)

GS_CHORDS_B = (
    (('C4', 'G4', 'D5', 'E5'), 2, 0.013),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.013),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.013),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.013),
    (('D4', 'A4', 'C5', 'E5'), 2, 0.013),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.013),
    (('G3', 'D4', 'G4', 'C5'), 2, 0.013),
    (('C4', 'G4', 'B4', 'D5', 'E5'), 2, 0.018),
)

GS_HALO_A = (
    ('A5', 0.5), ('G5', 0.5), ('A5', 0.5), ('C6', 0.5),
    ('D6', 0.5), ('E6', 0.5), ('D6', 0.5), ('C6', 0.5),
    ('A5', 0.5), ('G5', 0.5), ('A5', 0.5), ('G5', 0.5),
    ('E5', 0.5), ('G5', 0.5), ('E5', 0.5), ('D5', 0.5),
    ('C5', 0.5), ('D5', 0.5), ('E5', 0.5), ('G5', 0.5),
    ('A5', 0.5), ('G5', 0.5), ('E5', 0.5), ('D5', 0.5),
    ('C5', 0.5), ('D5', 0.5), ('E5', 0.5), ('G5', 0.5),
    ('D5', 0.5), ('E5', 0.5), ('D5', 1),
)

GS_HALO_B = (
    ('E5', 0.5), ('G5', 0.5), ('A5', 1),
    ('G5', 0.5), ('E5', 0.5), ('D5', 1),
    ('E5', 0.5), ('G5', 0.5), ('A5', 1),
    ('C6', 0.5), ('A5', 0.5), ('G5', 1),
    ('A5', 0.5), ('G5', 0.5), ('E5', 0.5), ('G5', 0.5),
    ('A5', 0.5), ('C6', 0.5), ('A5', 0.5), ('G5', 0.5),
    ('E5', 0.5), ('D5', 0.5), ('C5', 0.5), ('D5', 0.5),
    ('E5', 0.5), ('G5', 0.5), ('C6', 1),
)


# ==============================================================================
# 中国民乐 2：彩云追月（任光，1935，C 五声切分轻快节拍，124 BPM）
# ==============================================================================

CM_CHORDS_A = (
    (('C4', 'E4', 'G4', 'D5'), 2, 0.015),
    (('E4', 'G4', 'B4', 'D5'), 2, 0.015),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.015),
    (('G3', 'D4', 'G4', 'C5'), 2, 0.015),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.015),
    (('C4', 'E4', 'G4', 'D5'), 2, 0.015),
    (('D4', 'A4', 'C5', 'E5'), 2, 0.015),
    (('G3', 'D4', 'A4', 'C5'), 2, 0.015),
)

CM_CHORDS_B = (
    (('C4', 'E4', 'G4', 'D5'), 2, 0.014),
    (('E4', 'G4', 'B4', 'D5'), 2, 0.014),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.014),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.014),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.014),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.014),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.014),
    (('C4', 'G4', 'D5', 'E5', 'C6'), 2, 0.020),
)

CM_HALO_A = (
    ('G4', 1), ('C5', 0.5), ('D5', 0.5), ('E5', 1), ('G5', 0.5), ('E5', 0.5),
    ('D5', 0.5), ('C5', 0.5), ('D5', 0.5), ('C5', 0.5), ('A4', 0.5), ('G4', 1.5),
    ('A4', 1), ('C5', 0.5), ('D5', 0.5), ('E5', 1), ('D5', 0.5), ('C5', 0.5),
    ('A4', 0.5), ('G4', 0.5), ('A4', 0.5), ('C5', 0.5), ('D5', 2),
)

CM_HALO_B = (
    ('E5', 1), ('G5', 0.5), ('A5', 0.5), ('G5', 1), ('E5', 0.5), ('D5', 0.5),
    ('C5', 0.5), ('D5', 0.5), ('E5', 0.5), ('G5', 0.5), ('A5', 2),
    ('G5', 0.5), ('A5', 0.5), ('G5', 0.5), ('E5', 0.5), ('D5', 1), ('C5', 1),
    ('D5', 0.5), ('E5', 0.5), ('D5', 0.5), ('A4', 0.5), ('C5', 2),
)


# ==============================================================================
# 中国民乐 3：茉莉花（江南经典民歌，C 五声明快古筝版，112 BPM）
# ==============================================================================

JF_CHORDS_A = (
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.016),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.016),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.016),
    (('E4', 'G4', 'B4', 'D5'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.016),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
)

JF_CHORDS_B = (
    (('A3', 'E4', 'G4', 'C5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'E5'), 2, 0.016),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.016),
    (('G3', 'D4', 'E4', 'B4'), 2, 0.016),
    (('F3', 'C4', 'G4', 'A4'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'E5'), 2, 0.016),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.016),
    (('G3', 'D4', 'G4', 'C5'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5', 'C6'), 2, 0.022),
)

JF_HALO_A = (
    ('E5', 1), ('E5', 0.5), ('G5', 0.5), ('A5', 0.5), ('C6', 0.5), ('C6', 0.5), ('A5', 0.5),
    ('G5', 1), ('G5', 0.5), ('A5', 0.5), ('G5', 2),
    ('E5', 1), ('E5', 0.5), ('G5', 0.5), ('A5', 0.5), ('C6', 0.5), ('C6', 0.5), ('A5', 0.5),
    ('G5', 1), ('G5', 0.5), ('A5', 0.5), ('G5', 2),
    ('G5', 1), ('G5', 1), ('G5', 1), ('E5', 0.5), ('G5', 0.5),
    ('A5', 1), ('A5', 1), ('G5', 2),
)

JF_HALO_B = (
    ('E5', 1), ('D5', 0.5), ('E5', 0.5), ('G5', 1), ('E5', 0.5), ('D5', 0.5),
    ('C5', 1), ('C5', 0.5), ('D5', 0.5), ('C5', 2),
    ('E5', 0.5), ('D5', 0.5), ('C5', 0.5), ('E5', 0.5), ('D5', 1), ('E5', 0.5), ('G5', 0.5),
    ('A5', 1), ('C6', 0.5), ('A5', 0.5), ('G5', 2),
    ('D5', 1), ('E5', 0.5), ('G5', 0.5), ('D5', 0.5), ('E5', 0.5), ('C5', 0.5), ('A4', 0.5),
    ('G4', 1), ('A4', 1), ('C5', 2),
)


# ==============================================================================
# 曲目 4：Jingle Bells（明亮高八度欢快版，4/4 拍，122 BPM）
# ==============================================================================

JB_CHORDS_A = (
    (('C4', 'G4', 'B4', 'E5'), 2, 0.016),
    (('C4', 'G4', 'B4', 'E5'), 2, 0.014),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 2, 0.014),
    (('C4', 'G4', 'E5', 'G5'), 2, 0.016),
    (('A3', 'E4', 'G4', 'C5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'E5'), 2, 0.016),
    (('G3', 'F4', 'B4', 'E5'), 2, 0.018),
    (('F3', 'C4', 'E4', 'A4', 'F5'), 2, 0.015),
    (('F3', 'C4', 'E4', 'A4', 'F5'), 2, 0.013),
    (('F3', 'C4', 'E4', 'A4', 'E5'), 2, 0.015),
    (('E3', 'B3', 'D4', 'G4', 'E5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'E5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'D5'), 2, 0.015),
    (('G3', 'D4', 'F4', 'C5', 'D5'), 2, 0.018),
    (('G3', 'D4', 'F4', 'B4', 'G5'), 2, 0.018),
)

JB_CHORDS_B = (
    (('C4', 'G4', 'B4', 'E5'), 2, 0.016),
    (('C4', 'G4', 'B4', 'E5'), 2, 0.014),
    (('A3', 'E4', 'G4', 'B4', 'E5'), 2, 0.016),
    (('A3', 'E4', 'G4', 'B4', 'E5'), 2, 0.014),
    (('F3', 'C4', 'E4', 'A4', 'E5'), 2, 0.016),
    (('E3', 'C4', 'G4', 'C5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'D5'), 2, 0.016),
    (('G3', 'F4', 'B4', 'E5'), 2, 0.018),
    (('F3', 'C4', 'E4', 'A4', 'F5'), 2, 0.015),
    (('F3', 'C4', 'E4', 'A4', 'F5'), 2, 0.013),
    (('E3', 'B3', 'D4', 'G4', 'E5'), 2, 0.016),
    (('A3', 'E4', 'G4', 'C5', 'E5'), 2, 0.016),
    (('D4', 'A4', 'C5', 'F5', 'G5'), 2, 0.016),
    (('G3', 'D4', 'F4', 'B4', 'D5'), 2, 0.016),
    (('C4', 'G4', 'B4', 'D5', 'E5', 'C6'), 4, 0.022),
)

JB_HALO_A = (
    ('E5', 1), ('E5', 1), ('E5', 2),
    ('E5', 1), ('E5', 1), ('E5', 2),
    ('E5', 1), ('G5', 1), ('C5', 2),
    ('D5', 1), ('E5', 2), (None, 1),
    ('F5', 1), ('F5', 1), ('F5', 1), ('F5', 1),
    ('F5', 1), ('E5', 1), ('E5', 1), ('E5', 1),
    ('E5', 1), ('D5', 1), ('D5', 1), ('E5', 1),
    ('D5', 2), ('G5', 2),
)

JB_HALO_B = (
    ('E5', 1), ('E5', 1), ('E5', 2),
    ('E5', 1), ('E5', 1), ('E5', 2),
    ('E5', 1), ('G5', 1), ('C5', 2),
    ('D5', 1), ('E5', 2), (None, 1),
    ('F5', 1), ('F5', 1), ('F5', 1), ('F5', 1),
    ('F5', 1), ('E5', 1), ('E5', 1), ('E5', 1),
    ('G5', 1), ('G5', 1), ('F5', 1), ('D5', 1),
    ('C5', 4),
)


# ==============================================================================
# 曲目 5：We Wish You a Merry Christmas（轻快高八度华尔兹，3/4，128 BPM）
# ==============================================================================

MC_CHORDS_A = (
    (('G3', 'D4', 'F#4', 'B4', 'G5'), 3, 0.016),
    (('C4', 'G4', 'B4', 'E5'), 3, 0.015),
    (('A3', 'E4', 'G4', 'B4', 'A5'), 3, 0.016),
    (('D4', 'A4', 'C5', 'F#5'), 3, 0.015),
    (('B3', 'F#4', 'A4', 'D5', 'B5'), 3, 0.016),
    (('E3', 'B3', 'D4', 'G4', 'E5'), 3, 0.016),
    (('A3', 'E4', 'G4', 'C5'), 1.5, 0.014),
    (('D4', 'A4', 'C5', 'F#5'), 1.5, 0.014),
    (('G3', 'D4', 'F#4', 'A4', 'B4', 'G5'), 3, 0.020),
)

MC_CHORDS_B = (
    (('G3', 'D4', 'F#4', 'B4', 'G5'), 3, 0.016),
    (('B3', 'F#4', 'A4', 'D5', 'F#5'), 3, 0.016),
    (('E3', 'B3', 'D4', 'G4', 'E5'), 3, 0.016),
    (('D4', 'A4', 'C5', 'E5', 'A5'), 3, 0.016),
    (('B3', 'G4', 'B4', 'D5', 'B5'), 3, 0.016),
    (('C4', 'G4', 'B4', 'E5', 'D6'), 3, 0.016),
    (('A3', 'E4', 'G4', 'C5'), 1.5, 0.014),
    (('D4', 'A4', 'C5', 'F#5'), 1.5, 0.014),
    (('G3', 'D4', 'F#4', 'A4', 'B4', 'G5'), 3, 0.024),
)

MC_HALO_A = (
    ('G5', 1), ('G5', 0.5), ('A5', 0.5), ('G5', 0.5), ('F#5', 0.5),
    ('E5', 1), ('E5', 1), ('E5', 1),
    ('A5', 1), ('A5', 0.5), ('B5', 0.5), ('A5', 0.5), ('G5', 0.5),
    ('F#5', 1), ('D5', 1), ('D5', 1),
    ('B5', 1), ('B5', 0.5), ('C6', 0.5), ('B5', 0.5), ('A5', 0.5),
    ('G5', 1), ('E5', 1), ('D5', 0.5), ('D5', 0.5),
    ('E5', 1), ('A5', 1), ('F#5', 1),
    ('G5', 2), ('D5', 1),
)

MC_HALO_B = (
    ('G5', 1), ('G5', 1), ('G5', 1),
    ('F#5', 2), ('F#5', 1),
    ('G5', 1), ('F#5', 1), ('E5', 1),
    ('D5', 2), ('A5', 1),
    ('B5', 1), ('A5', 1), ('G5', 1),
    ('D6', 1), ('D5', 1), ('D5', 0.5), ('D5', 0.5),
    ('E5', 1), ('A5', 1), ('F#5', 1),
    ('G5', 2.5), (None, 0.5),
)


# ==============================================================================
# 曲目 6：新年好 / Happy New Year（喜庆高八度明快华尔兹，3/4，120 BPM）
# ==============================================================================

NY_CHORDS_A = (
    (('C4', 'G4', 'B4', 'E5'), 3, 0.016),
    (('C4', 'G4', 'D5', 'E5'), 3, 0.016),
    (('F3', 'C4', 'E4', 'A4', 'G5'), 3, 0.016),
    (('D4', 'A4', 'C5', 'E5'), 1.5, 0.014),
    (('G3', 'D4', 'F4', 'B4', 'D5'), 1.5, 0.014),
    (('D4', 'A4', 'C5', 'F5'), 3, 0.016),
    (('E3', 'B3', 'D4', 'G4', 'E5'), 1.5, 0.014),
    (('A3', 'E4', 'G4', 'C5'), 1.5, 0.014),
    (('D4', 'A4', 'C5', 'E5'), 1.5, 0.014),
    (('G3', 'F4', 'B4', 'D5'), 1.5, 0.014),
    (('C4', 'G4', 'B4', 'D5', 'E5'), 3, 0.020),
)

NY_CHORDS_B = (
    (('C4', 'G4', 'B4', 'E5', 'G5'), 3, 0.016),
    (('A3', 'E4', 'G4', 'B4', 'E5'), 3, 0.016),
    (('F3', 'C4', 'E4', 'A4', 'G5'), 3, 0.016),
    (('D4', 'A4', 'C5', 'F5'), 1.5, 0.014),
    (('G3', 'F4', 'B4', 'E5'), 1.5, 0.014),
    (('F3', 'C4', 'E4', 'A4', 'F5'), 3, 0.016),
    (('E3', 'B3', 'D4', 'G4', 'E5'), 1.5, 0.014),
    (('A3', 'E4', 'G4', 'B4', 'C5'), 1.5, 0.014),
    (('D4', 'A4', 'C5', 'E5'), 1.5, 0.014),
    (('G3', 'D4', 'F4', 'B4', 'D5'), 1.5, 0.014),
    (('C4', 'G4', 'B4', 'D5', 'E5', 'C6'), 3, 0.024),
)

NY_HALO = (
    ('C5', 0.5), ('C5', 0.5), ('C5', 1), ('G4', 1),
    ('E5', 0.5), ('E5', 0.5), ('E5', 1), ('C5', 1),
    ('C5', 0.5), ('E5', 0.5), ('G5', 1), ('G5', 1),
    ('F5', 0.5), ('E5', 0.5), ('D5', 2),
    ('D5', 0.5), ('E5', 0.5), ('F5', 1), ('F5', 1),
    ('E5', 0.5), ('D5', 0.5), ('E5', 1), ('C5', 1),
    ('C5', 0.5), ('E5', 0.5), ('D5', 1), ('G4', 1),
    ('B4', 0.5), ('D5', 0.5), ('C5', 2),
)


# ==============================================================================
# 曲目 7：卡农 / Canon in D（清澈明亮八音盒钢琴版，4/4，92 BPM）
# ==============================================================================

CANON_CHORDS_A = (
    (('D4', 'A4', 'C#5', 'F#5'), 2, 0.018),
    (('A3', 'E4', 'B4', 'C#5'), 2, 0.018),
    (('B3', 'F#4', 'A4', 'D5'), 2, 0.018),
    (('F#3', 'C#4', 'E4', 'A4'), 2, 0.018),
    (('G3', 'D4', 'F#4', 'B4'), 2, 0.018),
    (('F#3', 'D4', 'A4', 'D5'), 2, 0.018),
    (('G3', 'D4', 'F#4', 'A4', 'B4'), 2, 0.018),
    (('A3', 'E4', 'G4', 'B4', 'C#5'), 2, 0.018),
)

CANON_CHORDS_B = (
    (('D4', 'A4', 'C#5', 'E5', 'F#5'), 2, 0.016),
    (('A3', 'E4', 'A4', 'B4', 'C#5'), 2, 0.016),
    (('B3', 'F#4', 'A4', 'C#5', 'D5'), 2, 0.016),
    (('F#3', 'C#4', 'E4', 'A4', 'C#5'), 2, 0.016),
    (('G3', 'D4', 'F#4', 'B4', 'D5'), 2, 0.016),
    (('F#3', 'D4', 'F#4', 'A4', 'D5'), 2, 0.016),
    (('G3', 'D4', 'F#4', 'A4', 'B4'), 2, 0.016),
    (('A3', 'E4', 'G4', 'B4', 'C#5'), 2, 0.016),
    (('D4', 'A4', 'C#5', 'E5', 'F#5', 'D6'), 4, 0.026),
)

CANON_HALO_A = (
    ('F#5', 2), ('E5', 2), ('D5', 2), ('C#5', 2),
    ('B4', 2), ('A4', 2), ('B4', 2), ('C#5', 2),
)

CANON_HALO_B = (
    ('F#5', 0.5), ('E5', 0.5), ('D5', 0.5), ('F#5', 0.5),
    ('E5', 0.5), ('C#5', 0.5), ('A4', 0.5), ('E5', 0.5),
    ('D5', 0.5), ('B4', 0.5), ('F#4', 0.5), ('D5', 0.5),
    ('C#5', 0.5), ('A4', 0.5), ('F#4', 0.5), ('A4', 0.5),
    ('B4', 0.5), ('D5', 0.5), ('G5', 0.5), ('F#5', 0.5),
    ('F#5', 0.5), ('D5', 0.5), ('A4', 0.5), ('D5', 0.5),
    ('B4', 0.5), ('G5', 0.5), ('F#5', 0.5), ('E5', 0.5),
    ('E5', 0.5), ('A4', 0.5), ('C#5', 0.5), ('E5', 0.5),
    ('D5', 4),
)


def note_frequency(name):
    """'F#4' / 'Eb3' / 'E4' → Hz（低于 C3 自动抬高八度，保证手机外放清亮不发闷）"""
    text = name.strip().upper()
    if len(text) >= 2 and text[1] in ('#', 'B'):
        pitch = text[:2]
        octave = int(text[2:])
    else:
        pitch = text[0]
        octave = int(text[1:])
    if octave < 3:
        octave = 3
    semitones = NOTE_OFFSETS[pitch] + (octave - 4) * 12
    return 440.0 * (2.0 ** (semitones / 12.0))


def render_chord_note(frequency, seconds, amplitude, timbre='piano'):
    """清亮欢快和弦音色：支持亮音钢琴与古筝拨弦"""
    count = max(1, int(seconds * SAMPLE_RATE))
    t = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    out = np.zeros(count, dtype=np.float64)
    partials = GUZHENG_PARTIALS if timbre == 'guzheng' else BRIGHT_PIANO_PARTIALS
    attack_sec = 0.0035 if timbre == 'guzheng' else 0.0055
    decay_base = 0.92 if timbre == 'guzheng' else 1.08

    for ratio, level, decay in partials:
        partial = ratio * frequency
        if partial >= SAMPLE_RATE * 0.46:
            continue
        tau = max(0.12, decay * decay_base / max(0.55, (frequency / 330.0) ** 0.52))
        env = np.exp(-t / tau) * np.minimum(1.0, t / attack_sec)
        out += level * env * np.sin(2.0 * np.pi * partial * t)

    tail = min(count // 5, int(0.08 * SAMPLE_RATE))
    if tail > 1:
        out[-tail:] *= np.linspace(1.0, 0.0, tail)

    peak = np.max(np.abs(out))
    if peak > 0:
        out = out / peak * amplitude
    return out


def render_airy_pad(frequencies, seconds, amplitude):
    """轻盈通透高八度气声铺底（克制音量，仅托住空间感，绝不闷浊）"""
    if amplitude <= 0.001:
        return np.zeros(1, dtype=np.float64)
    count = max(1, int(seconds * SAMPLE_RATE))
    t = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    out = np.zeros(count, dtype=np.float64)

    attack = min(0.18, seconds * 0.25)
    release = min(0.28, seconds * 0.30)
    env = np.minimum(1.0, t / max(0.02, attack))
    rel_samples = max(1, int(release * SAMPLE_RATE))
    if rel_samples < count:
        env[-rel_samples:] *= np.linspace(1.0, 0.0, rel_samples)

    for freq in frequencies:
        f = freq * 2.0 if freq < 260.0 else freq
        if f * 2.0 >= SAMPLE_RATE * 0.46:
            continue
        out += 0.55 * np.sin(2.0 * np.pi * f * 0.9985 * t)
        out += 0.55 * np.sin(2.0 * np.pi * f * 1.0015 * t)

    out *= env
    peak = np.max(np.abs(out))
    if peak > 0:
        out = out / peak * amplitude
    return out


def render_bright_bell(frequency, seconds, amplitude, timbre='piano'):
    """清脆明亮的主旋律领奏（钢片琴/古筝高音清音）"""
    count = max(1, int(seconds * SAMPLE_RATE))
    t = np.arange(count, dtype=np.float64) / SAMPLE_RATE
    out = np.zeros(count, dtype=np.float64)
    partials = GUZHENG_PARTIALS if timbre == 'guzheng' else BRIGHT_BELL_PARTIALS

    for ratio, level, decay in partials:
        partial = ratio * frequency
        if partial >= SAMPLE_RATE * 0.46:
            continue
        tau = max(0.09, decay * 0.72 / max(0.55, (frequency / 520.0) ** 0.45))
        env = np.exp(-t / tau) * np.minimum(1.0, t / 0.004)
        out += level * env * np.sin(2.0 * np.pi * partial * t)

    peak = np.max(np.abs(out))
    if peak > 0:
        out = out / peak * amplitude
    return out


def add_at(track, voice, start_seconds):
    start = int(start_seconds * SAMPLE_RATE)
    end = min(len(track), start + len(voice))
    if end > start:
        track[start:end] += voice[: end - start]


def render_section(track, progression, halo, beat_sec, offset_seconds, pad_level, halo_level, meter, timbre):
    """渲染欢快明朗的和弦节奏织体"""
    cursor = offset_seconds

    for notes, beats, strum in progression:
        duration = beats * beat_sec
        freqs = [note_frequency(n) for n in notes]

        pad_freqs = freqs[1: min(4, len(freqs))] or freqs[:2]
        add_at(track, render_airy_pad(pad_freqs, duration + 0.25, pad_level), cursor)

        per_note_amp = 0.22 / (len(freqs) ** 0.42)
        for idx, freq in enumerate(freqs):
            weight = 0.88 if idx == 0 else (1.08 if idx == len(freqs) - 1 else 0.96)
            add_at(
                track,
                render_chord_note(freq, duration + 0.85, per_note_amp * weight, timbre),
                cursor + idx * strum,
            )

        if meter == 3 and beats >= 3 and len(freqs) >= 3:
            # 轻快 3/4 华尔兹：第 2、3 拍清脆跳跃点缀
            for wbeat, scale in ((1.0, 0.56), (2.0, 0.48)):
                add_at(track, render_chord_note(freqs[-2], beat_sec * 0.9, per_note_amp * scale, timbre), cursor + wbeat * beat_sec)
                add_at(track, render_chord_note(freqs[-1], beat_sec * 0.95, per_note_amp * scale * 1.08, timbre), cursor + wbeat * beat_sec + 0.015)
        elif meter == 4 and beats >= 2 and len(freqs) >= 3:
            # 欢快 4/4：拍内轻快弹跳 + 后半拍星光回应
            add_at(track, render_chord_note(freqs[-2], beat_sec * 0.85, per_note_amp * 0.52, timbre), cursor + beat_sec * 0.5)
            add_at(track, render_chord_note(freqs[-1], beat_sec * 0.95, per_note_amp * 0.62, timbre), cursor + beat_sec)
            add_at(track, render_chord_note(freqs[-2], beat_sec * 0.8, per_note_amp * 0.46, timbre), cursor + beat_sec * 1.5)

        cursor += duration

    halo_cursor = offset_seconds
    for name, beats in halo:
        seconds = beats * beat_sec
        if name is not None:
            add_at(track, render_bright_bell(note_frequency(name), seconds + 0.55, halo_level, timbre), halo_cursor)
        halo_cursor += seconds

    if abs(cursor - halo_cursor) > 1e-6:
        raise SystemExit('和弦与顶音长度不一致：%.3fs vs %.3fs' % (cursor, halo_cursor))

    return cursor


def apply_bright_room(track):
    """清爽短混响：保留明快颗粒感，不拖泥带水"""
    out = track.copy()
    taps = (
        (0.029, 0.18),
        (0.059, 0.12),
        (0.097, 0.08),
        (0.149, 0.05),
    )
    for delay_sec, gain in taps:
        shift = int(delay_sec * SAMPLE_RATE)
        if shift < len(out):
            out[shift:] += track[:-shift] * gain
    return out


def master(track):
    """清透母带：135Hz 轻高通去沉闷 + 空气感提亮（彻底告别低沉浑浊）"""
    room = apply_bright_room(track)

    # 一阶 135Hz 高通滤波，滤掉手机小喇叭发闷的低频淤积
    rc = 1.0 / (2.0 * np.pi * 135.0)
    dt = 1.0 / SAMPLE_RATE
    alpha = rc / (rc + dt)
    hp = np.empty_like(room)
    hp[0] = room[0]
    for i in range(1, len(room)):
        hp[i] = alpha * (hp[i - 1] + room[i] - room[i - 1])

    # 轻度高频明亮度提升（pre-emphasis 12%）
    bright = np.empty_like(hp)
    bright[0] = hp[0]
    bright[1:] = hp[1:] + 0.14 * (hp[1:] - hp[:-1])

    peak = float(np.max(np.abs(bright)))
    if peak > 0:
        bright = bright / peak
    bright = np.tanh(bright * 1.12) / np.tanh(1.12)
    return bright


def fade_edges(track):
    fade_in = int(0.16 * SAMPLE_RATE)
    fade_out = int(0.45 * SAMPLE_RATE)
    length = len(track)
    if fade_in + fade_out >= length:
        return track
    track[:fade_in] *= np.linspace(0.0, 1.0, fade_in)
    track[-fade_out:] *= np.linspace(1.0, 0.0, fade_out)
    return track


def write_wav(samples, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    peak = float(np.max(np.abs(samples)))
    if peak > 0:
        samples = samples / peak * 0.92
    pcm = np.clip(samples, -1.0, 1.0)
    pcm16 = (pcm * 32767.0).astype(np.int16)
    with wave.open(path, 'wb') as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(pcm16.tobytes())


def find_ffmpeg():
    for candidate in (
        os.environ.get('FFMPEG_PATH'),
        'ffmpeg',
        r'D:\DVDVideoSoft\Free YouTube Download\ffmpeg.exe',
    ):
        if not candidate:
            continue
        try:
            subprocess.run(
                [candidate, '-hide_banner', '-loglevel', 'error', '-version'],
                check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            return candidate
        except (OSError, subprocess.CalledProcessError):
            continue
    raise SystemExit('未找到 ffmpeg，无法生成 MP3')


def encode_mp3(ffmpeg, wav_path, mp3_path, title):
    os.makedirs(os.path.dirname(mp3_path), exist_ok=True)
    subprocess.run(
        [
            ffmpeg, '-y', '-hide_banner', '-loglevel', 'error',
            '-i', wav_path,
            '-codec:a', 'libmp3lame',
            '-b:a', BITRATE,
            '-ac', '1',
            '-ar', str(SAMPLE_RATE),
            '-metadata', 'title=' + title,
            '-metadata', 'artist=Archive 2026',
            mp3_path,
        ],
        check=True,
    )


def build_song(ffmpeg, slug, title, bpm, meter, timbre, sections):
    beat_sec = 60.0 / bpm
    total_beats = sum(sum(beats for _, beats, _ in prog) for prog, _, _, _ in sections)
    total_seconds = total_beats * beat_sec + 1.2

    track = np.zeros(int(total_seconds * SAMPLE_RATE), dtype=np.float64)
    offset = 0.0
    for prog, halo, pad_level, halo_level in sections:
        offset = render_section(track, prog, halo, beat_sec, offset, pad_level, halo_level, meter, timbre)

    expected_end = total_beats * beat_sec
    if abs(offset - expected_end) > 1e-6:
        raise SystemExit('%s 段落未对齐：%.3fs vs %.3fs' % (slug, offset, expected_end))

    track = fade_edges(master(track))
    wav_path = os.path.join(TMP_DIR, slug + '.wav')
    mp3_path = os.path.join(SRC_DIR, slug + '.mp3')
    write_wav(track, wav_path)
    encode_mp3(ffmpeg, wav_path, mp3_path, title)
    size_kb = os.path.getsize(mp3_path) / 1024.0
    print(f'  ✅ {slug}.mp3 — {title} | {total_seconds:.1f}s | {size_kb:.1f} KB | {bpm} BPM ({timbre})')
    return size_kb


def main():
    ffmpeg = find_ffmpeg()
    print(f'开始合成 7 首清亮欢快中外和弦配乐（{SAMPLE_RATE}Hz / {BITRATE} 单声道）：')
    total_kb = 0.0
    # 3 首中国欢快民乐（古筝清脆拨弦和弦）
    total_kb += build_song(
        ffmpeg, 'golden-snake', 'Golden Snake Dance (Festive Guzheng Chords)', 132, 4, 'guzheng',
        (
            (GS_CHORDS_A, GS_HALO_A, 0.06, 0.27),
            (GS_CHORDS_B, GS_HALO_B, 0.07, 0.29),
            (GS_CHORDS_A, GS_HALO_A, 0.07, 0.28),
            (GS_CHORDS_B, GS_HALO_B, 0.08, 0.30),
        ),
    )
    total_kb += build_song(
        ffmpeg, 'clouds-chasing-moon', 'Colorful Clouds Chasing the Moon (Bright Chords)', 124, 4, 'guzheng',
        (
            (CM_CHORDS_A, CM_HALO_A, 0.06, 0.26),
            (CM_CHORDS_B, CM_HALO_B, 0.07, 0.28),
            (CM_CHORDS_A, CM_HALO_A, 0.07, 0.27),
            (CM_CHORDS_B, CM_HALO_B, 0.08, 0.29),
        ),
    )
    total_kb += build_song(
        ffmpeg, 'jasmine-flower', 'Jasmine Flower (Bright Guzheng Chords)', 112, 4, 'guzheng',
        (
            (JF_CHORDS_A, JF_HALO_A, 0.06, 0.26),
            (JF_CHORDS_B, JF_HALO_B, 0.07, 0.28),
        ),
    )
    # 4 首提亮八度全球欢快经典（清亮钢琴 + 钢片琴领奏）
    total_kb += build_song(
        ffmpeg, 'jingle-bells', 'Jingle Bells (Bright Cheerful Chords)', 122, 4, 'piano',
        (
            (JB_CHORDS_A, JB_HALO_A, 0.06, 0.25),
            (JB_CHORDS_B, JB_HALO_B, 0.07, 0.28),
        ),
    )
    total_kb += build_song(
        ffmpeg, 'merry-christmas', 'We Wish You a Merry Christmas (Bright Waltz)', 128, 3, 'piano',
        (
            (MC_CHORDS_A, MC_HALO_A, 0.06, 0.25),
            (MC_CHORDS_B, MC_HALO_B, 0.07, 0.28),
        ),
    )
    total_kb += build_song(
        ffmpeg, 'happy-new-year', 'Happy New Year (Bright Festive Chords)', 120, 3, 'piano',
        (
            (NY_CHORDS_A, NY_HALO, 0.06, 0.25),
            (NY_CHORDS_B, NY_HALO, 0.07, 0.28),
        ),
    )
    print(f'六首欢快和弦配乐总计：{total_kb:.1f} KB')


if __name__ == '__main__':
    main()
