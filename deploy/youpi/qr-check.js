const picker=document.getElementById("file");
const result=document.getElementById("result");
picker.onchange=async()=>{
  const file=picker.files[0];
  if(!file)return;
  result.textContent="Reading QR...";
  picker.disabled=true;
  let image;
  try{
    image=await createImageBitmap(file);
    const canvas=document.createElement("canvas");
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    let code;
    for(const width of [1600,1000,600]){
      const scale=Math.min(width/Math.max(image.width,image.height),2);
      canvas.width=Math.round(image.width*scale);
      canvas.height=Math.round(image.height*scale);
      ctx.fillStyle="white";
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(image,0,0,canvas.width,canvas.height);
      code=jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height);
      if(code)break;
    }
    if(!code)throw Error();
    const url=new URL(code.data);
    const p=url.searchParams;
    if(url.protocol!=="upi:"||url.host!=="pay"||!p.get("pa")||["pa","pn","mc"].some(k=>p.getAll(k).length>1)){
      result.textContent="Choose a merchant UPI payment QR.";return;
    }
    const mc=p.get("mc");
    const lines=["UPI ID: "+p.get("pa"),"Payee: "+(p.get("pn")||"Not included"),
      "MCC: "+(mc||"Not included")];
    if(!/^[0-9]{4}$/.test(mc)||mc==="0000")lines.push("Ask PhonePe Business to confirm the merchant category code.");
    lines.push("Confirm online Intent eligibility with the provider before going live.");
    result.textContent=lines.join("\n\n");
  }catch{ result.textContent="Could not read this image. Try the original downloaded QR or crop around the code with a white border."; }
  finally{image?.close();picker.value="";picker.disabled=false;}
};
