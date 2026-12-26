window.__ModuleLoader__.load({
  id:'@fixture/telemono-space',
  factory(require){
    const h=require('react').createElement
    return {inject:['slots'],apply(ctx){
      const layout=['page','drawer','preview']
      for(const kind of layout){
        const id='fixture-'+kind
        ctx.slots.inject('personal-agent.space.item',()=>ctx.slots.register(
          {name:'personal-agent.space.item',id},
          ({open})=>h('button',{className:'pa-space-item','aria-label':id,onClick:()=>open(id,'Fixture',kind)},kind[0])))
        ctx.slots.inject('personal-agent.space.page',()=>ctx.slots.register(
          {name:'personal-agent.space.page',key:id},
          ({onClose})=>h('button',{onClick:onClose},'Close body '+kind)))
      }
    }}
  }
})
