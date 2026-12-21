# Neon Kalimba

![칼림바 따라치기 미리보기](og.png)

17키 칼림바(C조) 따라치기 웹앱: https://gomgi851.github.io/neon-kalimba/

- 떨어지는 음표를 보며 화면 속 칼림바나 진짜 칼림바로 연습
- mp3, m4a, wav, MIDI, 숫자 악보를 칼림바 악보로 변환 (모두 기기 안에서 처리)
- 숫자 악보를 보기 좋은 악보 그림으로 만들고 고치기 (sheet.html): 박자 밑줄, 화음, 왼손·오른손 색 구분, 이미지 저장
- 아이폰: Safari에서 열고 공유 → 홈 화면에 추가

빌드 과정 없이 정적 파일만으로 동작합니다.

## 사용한 오픈소스

- [Basic Pitch](https://github.com/spotify/basic-pitch-ts) 모델 (Spotify, Apache-2.0)
- [TensorFlow.js](https://github.com/tensorflow/tfjs) (Google, Apache-2.0)

라이선스 전문은 `vendor/LICENSE-Apache-2.0.txt`에 있습니다.

- 글꼴: [Neo둥근모](https://github.com/neodgm/neodgm) (Eunbin Jeong, SIL Open Font License 1.1, `vendor/LICENSE-NeoDunggeunmo-OFL.txt`)
- 소나티네 Op.36 No.1 3악장: [Mutopia Project](https://www.mutopiaproject.org/cgibin/piece-info.cgi?id=804) 의 퍼블릭 도메인 악보(MIDI)에서 멜로디를 옮김
