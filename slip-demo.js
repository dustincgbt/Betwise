(() => {
  "use strict";
  const dialog=document.getElementById("slip-demo-dialog"), pane=document.getElementById("slip-demo-body"),
    stepper=document.getElementById("slip-demo-step"), heading=document.getElementById("slip-demo-title");
  const picks=[
    {id:"qb1",name:"Caleb Williams",matchup:"Chicago · Quarterback",estimate:"253.8 passing yards",form:"Example recent range: 205–297 yards",line:"Over 245.5 passing yards",price:"-110",eligible:true},
    {id:"qb2",name:"C.J. Stroud",matchup:"Houston · Quarterback",estimate:"221.4 passing yards",form:"Example recent range: 183–260 yards",line:"Over 214.5 passing yards",price:"-115",eligible:true},
    {id:"manual",name:"Research-only example",matchup:"Research pick · Copy only",line:"Over 225.5 passing yards",price:"+105",eligible:false},
  ];
  const make=(tag,value,cls)=>{
    const element=document.createElement(tag);
    if(value)element.textContent=value;
    if(cls)element.className=cls;
    return element;
  };
  const button=(label, act, cls)=>{
    const b=make("button",label,cls);b.type="button";b.onclick=act;return b;
  };
  let chosen=new Set(), stage=0;
  const selection=()=>picks.filter(p=>chosen.has(p.id));
  const focus=()=>heading.focus({preventScroll:true});
  function row(p, removable=false) {
    const wrap=make("div",null,"slip-pick"), l=make("div"), r=make("div",null,"slip-pick-aside");
    l.append(make("strong",p.name+" · "+p.line),make("span",p.eligible?"DraftKings · Sample odds":p.matchup));
    r.append(make("span",p.price,"slip-price"));
    if(removable){const remove=button("Remove",()=>{chosen.delete(p.id);paint();focus()});remove.setAttribute("aria-label","Remove "+p.name);r.append(remove)}
    wrap.append(l,r);return wrap;
  }
  function move(n){stage=n;paint();focus();}
  function paint() {
    const current=selection();
    pane.replaceChildren();
    const stages=["1 of 3 · Research","2 of 3 · Build your slip","3 of 3 · Review handoff","3 of 3 · Walkthrough complete"];
    stepper.textContent=stages[stage];
    if(stage===0) {
      heading.textContent="Start with player research";
      pane.append(make("p","Compare the next-game estimate with the sportsbook line. These example prices and projections are not current."));
      for(const p of picks.slice(0,2)){
        const card=make("article",null,"slip-demo-card");
        card.append(make("h3",p.name),make("span",p.matchup,"slip-demo-muted"),
          make("p","Next-game estimate: "+p.estimate),make("p",p.form,"slip-demo-muted"));
        const add=button(chosen.has(p.id)?"Added: "+p.line:p.line+" ("+p.price+")",()=>{
          chosen.has(p.id)?chosen.delete(p.id):chosen.add(p.id);
          paint();
          pane.querySelector("[data-demo-pick='"+p.id+"']")?.focus();
        });
        add.dataset.demoPick=p.id;add.setAttribute("aria-pressed",String(chosen.has(p.id)));
        card.append(add);pane.append(card);
      }
      const next=button("Review sample slip ("+current.length+")",()=>move(1));
      next.disabled=!current.length;
      pane.append(next);
    } else if(stage===1) {
      heading.textContent="Review your sample slip";
      const card=make("div",null,"slip-demo-card");
      if(!current.length)card.append(make("p","No picks yet. Go back to add an example."));
      for(const p of current)card.append(row(p,true));
      pane.append(card);
      const status=make("p",null,"slip-demo-muted");status.setAttribute("role","status");
      const unsupported=current.some(p=>!p.eligible);
      status.textContent=unsupported?"A research-only pick can’t transfer. Remove it or use Copy picks.":"In the live flow, the sportsbook must support every selection before the slip can open.";
      const open=button("Open in DraftKings (demo)",()=>move(2));
      open.disabled=unsupported||!current.length;
      const copy=button("Copy sample picks",async()=>{
        const value=current.map(p=>p.name+" · "+p.line+" ("+p.price+")").join("\n");
        try{await navigator.clipboard.writeText(value);status.textContent="Sample picks copied. Nothing was sent to a sportsbook."}
        catch{const a=make("textarea");a.value=value;a.readOnly=true;a.setAttribute("aria-label","Sample picks to copy");pane.append(a);a.select()}
      },"slip-demo-secondary");
      copy.disabled=!current.length;
      const actions=make("div",null,"slip-demo-actions");
      actions.append(open,copy);
      pane.append(actions,status,
        button(chosen.has("manual")?"Remove research-only example":"Add a research-only example",()=>{
          chosen.has("manual")?chosen.delete("manual"):chosen.add("manual");paint();focus();
        },"slip-demo-secondary"),
        button("Back to research",()=>move(0),"slip-demo-secondary"));
    } else if(stage===2) {
      heading.textContent="Open your bet slip";
      pane.append(make("p","This recreates the handoff screen. On a live transfer, Continue opens the sportsbook app or website. The sportsbook shows the current prices and handles any final decision."));
      const card=make("div",null,"slip-demo-card");
      current.forEach(p=>card.append(row(p)));
      pane.append(card,button("Continue to DraftKings (demo)",()=>move(3)),
        button("Back to sample slip",()=>move(1),"slip-demo-secondary"));
    } else {
      heading.textContent="You’ve reached sportsbook review";
      pane.append(make("p","In a live transfer, you’d check that every selection and price matches and decide whether to proceed in DraftKings. Better Gamblers never submits a wager. This demo did not open an account, send a pick, or place a bet."),
        button("Back to sample slip",()=>move(1),"slip-demo-secondary"),
        button("Finish walkthrough",()=>dialog.close()));
    }
  }
  for(const trigger of document.querySelectorAll("[data-start-slip-demo]")){
    trigger.addEventListener("click",()=>{
      chosen=new Set();stage=0;paint();dialog.showModal();focus();
    });
  }
  document.getElementById("close-slip-demo").onclick=()=>dialog.close();
  if(new URLSearchParams(location.search).get("demo")==="slip")document.querySelector("[data-start-slip-demo]").click();
})();
