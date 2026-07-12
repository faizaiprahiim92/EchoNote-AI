from sumy.parsers.plaintext import PlaintextParser
from sumy.nlp.tokenizers import Tokenizer
from sumy.summarizers.lsa import LsaSummarizer
from sumy.nlp.stemmers import Stemmer
from sumy.utils import get_stop_words

def summarize(text, num_sentences=3):
    if not text or len(text.strip()) < 10:
        return text
    
    try:
        parser = PlaintextParser.from_string(text, Tokenizer("english"))
        stemmer = Stemmer("english")
        summarizer = LsaSummarizer(stemmer)
        summarizer.stop_words = get_stop_words("english")
        
        summary = summarizer(parser.document, num_sentences)
        result = ' '.join([str(sentence) for sentence in summary])
        
        if not result.strip():
            return text
        
        return result
    except:
        return text
