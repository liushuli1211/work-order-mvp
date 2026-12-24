import {test,expect} from 'vitest'
import {feedbackTopics,useFeedback,maxMessageLength} from '../../apps/web/src/components/feedback.js'

test('每种催办用语可以单选、反选和组合，顺序与选择一致',()=>{
  const {message,active,choose}=useFeedback()
  const initial=message.value
  expect(initial).toBe('请尽快办理以下工单。')
  for(const [id,[,wording]] of feedbackTopics.entries()){
    choose(id)
    expect(active.value).toEqual([id])
    expect(message.value).toBe(wording)
    expect(message.value).not.toMatch(/反馈|回复|说明原因/)
    choose(id)
    expect(message.value).toBe(initial)
  }
  choose(4);choose(2);choose(1);choose(2)
  expect(active.value).toEqual([4,1])
  expect(message.value).toBe('1. '+feedbackTopics[4][1]+'\n2. '+feedbackTopics[1][1])
  choose()
  expect(message.value).toBe(initial)
})
test('手写消息不被替换，超长提示拒绝加入而不丢稿，弹窗互相隔离',()=>{
  const {message,active,choose,warning}=useFeedback()
  choose(0)
  message.value='保留我写的内容。'
  expect(active.value).toEqual([])
  choose(3)
  expect(message.value).toBe('保留我写的内容。\n'+feedbackTopics[3][1])
  choose(4)
  expect(message.value).toBe('保留我写的内容。\n1. '+feedbackTopics[3][1]+'\n2. '+feedbackTopics[4][1])
  choose()
  expect(message.value).toBe('保留我写的内容。')
  message.value='字'.repeat(maxMessageLength)
  choose(0)
  expect(message.value).toBe('字'.repeat(maxMessageLength))
  expect(active.value).toEqual([])
  expect(warning.value).toContain('1000')
  expect(useFeedback().warning.value).toBe('')
})
