from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.util import Inches, Pt
from pptx.oxml.xmlchemy import OxmlElement
from pptx.oxml.ns import nsmap

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)

PURPLE = RGBColor(128, 0, 255)
BLUE = RGBColor(0, 100, 255)
DARK_BG = RGBColor(20, 20, 40)
WHITE = RGBColor(255, 255, 255)
LIGHT_PURPLE = RGBColor(100, 50, 200)

def add_dark_background(slide):
    background = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, prs.slide_width, prs.slide_height)
    background.fill.solid()
    background.fill.fore_color.rgb = DARK_BG
    background.line.fill.background()

def add_title(slide, text, font_size=44):
    title_box = slide.shapes.add_textbox(Inches(0.5), Inches(0.5), Inches(12), Inches(1.5))
    tf = title_box.text_frame
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(font_size)
    p.font.bold = True
    p.font.color.rgb = WHITE
    p.alignment = PP_ALIGN.CENTER

def add_bullets(slide, items, top=2.0):
    tb = slide.shapes.add_textbox(Inches(1), Inches(top), Inches(11), Inches(5))
    tf = tb.text_frame
    tf.word_wrap = True
    for i, item in enumerate(items):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()
        p.text = "• " + item
        p.font.size = Pt(28)
        p.font.color.rgb = WHITE
        p.space_after = Pt(12)

# 1. Title Slide
slide_layout = prs.slide_layouts[6]
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)

title_box = slide.shapes.add_textbox(Inches(0), Inches(2.5), Inches(13.333), Inches(2))
tf = title_box.text_frame
p = tf.paragraphs[0]
p.text = "EchoNote AI"
p.font.size = Pt(60)
p.font.bold = True
p.font.color.rgb = PURPLE
p.alignment = PP_ALIGN.CENTER

subtitle_box = slide.shapes.add_textbox(Inches(0), Inches(4.5), Inches(13.333), Inches(1.5))
tf2 = subtitle_box.text_frame
p2 = tf2.paragraphs[0]
p2.text = "Smart Voice to Text System"
p2.font.size = Pt(36)
p2.font.color.rgb = BLUE
p2.alignment = PP_ALIGN.CENTER

# 2. Introduction
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Introduction", 40)
add_bullets(slide, [
    "EchoNote AI is a smart voice-to-text system",
    "Records audio and video",
    "Converts speech into text"
], top=2.0)

# 3. Problem
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Problem", 40)
add_bullets(slide, [
    "Hard to take notes while listening",
    "Time-consuming transcription",
    "No real-time captions"
], top=2.0)

# 4. Solution
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Solution", 40)
add_bullets(slide, [
    "Speech-to-text conversion",
    "Live captions",
    "Recording system"
], top=2.0)

# 5. Main Features
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Main Features", 40)
add_bullets(slide, [
    "Audio recording",
    "Video recording",
    "Live captions",
    "Save recordings"
], top=2.0)

# 6. AI Tools Used
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "AI Tools Used", 40)
add_bullets(slide, [
    "Speech Recognition → voice to text",
    "Text-to-Speech → text to audio",
    "AI Summarization → short summaries",
    "NLP → text understanding",
    "Media APIs → recording",
    "FFmpeg → media processing"
], top=2.0)

# 7. System Flow
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "System Flow", 40)

flow_box = slide.shapes.add_textbox(Inches(2), Inches(3), Inches(9), Inches(2))
tf = flow_box.text_frame
p = tf.paragraphs[0]
p.text = "Record → Process → Convert → Display"
p.font.size = Pt(36)
p.font.bold = True
p.font.color.rgb = BLUE
p.alignment = PP_ALIGN.CENTER

# 8. Technology Used
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Technology Used", 40)
add_bullets(slide, [
    "HTML, CSS, JavaScript",
    "Flask (Python)",
    "SQLite",
    "FFmpeg"
], top=2.0)

# 9. Advantages
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Advantages", 40)
add_bullets(slide, [
    "Fast",
    "Easy to use",
    "Real-time results"
], top=2.0)

# 10. Conclusion
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)
add_title(slide, "Conclusion", 40)
add_bullets(slide, [
    "Saves time",
    "Improves productivity",
    "Easy to use"
], top=2.0)

# 11. Thank You
slide = prs.slides.add_slide(slide_layout)
add_dark_background(slide)

thank_box = slide.shapes.add_textbox(Inches(0), Inches(3), Inches(13.333), Inches(2))
tf = thank_box.text_frame
p = tf.paragraphs[0]
p.text = "Thank You"
p.font.size = Pt(56)
p.font.bold = True
p.font.color.rgb = PURPLE
p.alignment = PP_ALIGN.CENTER

prs.save("EchoNote_AI_Presentation_v2.pptx")
print("Presentation created: EchoNote_AI_Presentation_v2.pptx")